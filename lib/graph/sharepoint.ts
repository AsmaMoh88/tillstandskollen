import { Client } from '@microsoft/microsoft-graph-client'

// ─── Public types ──────────────────────────────────────────────────────────────

export interface Site {
  id: string
  displayName: string
  webUrl: string
}

export interface SitePermission {
  msPermissionId: string
  principalType: 'user' | 'group' | 'anyone'
  email: string
  displayName: string
  permissionLevel: 'owner' | 'write' | 'read'
  isInherited: boolean
  siteId: string
  driveId: string
}

export interface GraphUser {
  id: string
  displayName: string
  mail: string
  accountEnabled: boolean
  userType: string
}

// ─── Public API ────────────────────────────────────────────────────────────────

export async function getSites(client: Client): Promise<Site[]> {
  const results: Site[] = []
  let response = await client.api('/sites').query('search=*').get()
  for (const s of response.value ?? []) {
    results.push({ id: s.id, displayName: s.displayName || '', webUrl: s.webUrl || '' })
  }
  while (response['@odata.nextLink']) {
    response = await client.api(response['@odata.nextLink']).get()
    for (const s of response.value ?? []) {
      results.push({ id: s.id, displayName: s.displayName || '', webUrl: s.webUrl || '' })
    }
  }
  return results
}

export async function getUsers(client: Client): Promise<GraphUser[]> {
  const results: GraphUser[] = []
  let response = await client
    .api('/users')
    .select('id,displayName,mail,accountEnabled,userType')
    .top(999)
    .get()

  const pushUsers = (items: Record<string, unknown>[]) => {
    for (const u of items) {
      if (u.mail) {
        results.push({
          id: u.id as string,
          displayName: (u.displayName as string) || '',
          mail: (u.mail as string).toLowerCase(),
          accountEnabled: (u.accountEnabled as boolean) !== false,
          userType: (u.userType as string) || 'Member',
        })
      }
    }
  }

  pushUsers(response.value ?? [])
  while (response['@odata.nextLink']) {
    response = await client.api(response['@odata.nextLink']).get()
    pushUsers(response.value ?? [])
  }
  return results
}

/**
 * Comprehensive site permission scan.
 *  - Scans all document libraries (drives)
 *  - Scans top-level folder permissions (broken inheritance only)
 *  - Expands M365 group memberships via Graph API
 *  - Expands SharePoint site groups via SharePoint REST API
 *  Returns individual-user-level SitePermission records (groups already resolved).
 */
export async function getSitePermissions(
  client: Client,
  site: Site,
  spAccessToken: string,
  log: (msg: string) => void = console.log
): Promise<SitePermission[]> {
  // Step 1: collect raw Graph permission entries from all drives + top-level folders
  type RawEntry = {
    perm: Record<string, unknown>
    driveId: string
    isFromFolder: boolean
  }
  const rawEntries: RawEntry[] = []

  let drives: Record<string, unknown>[] = []
  try {
    const dr = await client.api(`/sites/${site.id}/drives`).get()
    drives = dr.value ?? []
  } catch (err) {
    log(`[graph] Cannot get drives for "${site.displayName}": ${err}`)
    return []
  }

  for (const drive of drives) {
    const driveId = drive.id as string

    // Root permissions
    try {
      const rootResp = await client.api(`/drives/${driveId}/root/permissions`).get()
      for (const p of rootResp.value ?? []) {
        rawEntries.push({ perm: p as Record<string, unknown>, driveId, isFromFolder: false })
      }
    } catch (err) {
      log(`[graph] Cannot get root permissions for drive ${driveId}: ${err}`)
    }

    // Top-level folders — only scan permissions where inheritance is broken
    try {
      const childrenResp = await client
        .api(`/drives/${driveId}/root/children`)
        .select('id,name,folder')
        .top(50)
        .get()
      const folders = (childrenResp.value ?? []).filter(
        (item: Record<string, unknown>) => item.folder
      )
      for (const folder of folders) {
        try {
          const folderPermsResp = await client
            .api(`/drives/${driveId}/items/${folder.id}/permissions`)
            .get()
          const uniquePerms = (folderPermsResp.value ?? []).filter(
            (p: Record<string, unknown>) => !p.inheritedFrom
          )
          for (const p of uniquePerms) {
            rawEntries.push({
              perm: p as Record<string, unknown>,
              driveId,
              isFromFolder: true,
            })
          }
        } catch {
          // skip inaccessible folders
        }
      }
    } catch {
      // skip folder listing errors
    }
  }

  // Step 2: collect unique group IDs needing expansion
  const m365GroupIds = new Set<string>()
  const spGroupIds   = new Set<string>()

  for (const { perm } of rawEntries) {
    collectGroupIds(perm, m365GroupIds, spGroupIds)
  }

  log(
    `[graph] "${site.displayName}": ${rawEntries.length} raw entries, ` +
    `${m365GroupIds.size} M365 groups, ${spGroupIds.size} SP groups to expand`
  )

  // Step 3: batch-expand all groups in parallel (with per-group error handling)
  const m365Cache = new Map<string, Array<{ email: string; displayName: string }>>()
  const spCache   = new Map<string, Array<{ email: string; displayName: string }>>()

  await Promise.allSettled([
    ...[...m365GroupIds].map(async (gid) => {
      const members = await expandM365Group(client, gid)
      m365Cache.set(gid, members)
    }),
    ...[...spGroupIds].map(async (gid) => {
      const members = await expandSpGroup(site.webUrl, gid, spAccessToken)
      spCache.set(gid, members)
    }),
  ])

  // Step 4: convert raw entries → individual SitePermission records
  const permissions: SitePermission[] = []
  for (const { perm, driveId, isFromFolder } of rawEntries) {
    const converted = convertPermEntry(
      perm, site.id, driveId, isFromFolder, m365Cache, spCache
    )
    permissions.push(...converted)
  }

  return permissions
}

// ─── Group expansion ────────────────────────────────────────────────────────────

async function expandM365Group(
  client: Client,
  groupId: string
): Promise<Array<{ email: string; displayName: string }>> {
  const members: Array<{ email: string; displayName: string }> = []
  try {
    let url = `/groups/${groupId}/members?$select=id,displayName,mail,accountEnabled,userType&$top=999`
    while (url) {
      const resp = await client.api(url).get()
      for (const m of resp.value ?? []) {
        const mail = (m.mail as string | undefined)?.toLowerCase()
        if (mail) {
          members.push({ email: mail, displayName: (m.displayName as string) || mail })
        }
      }
      url = (resp['@odata.nextLink'] as string) ?? ''
    }
  } catch (err) {
    // 404 = group not found or we lack permission — silent
    const code = (err as Record<string, unknown>)?.statusCode as number | undefined
    if (code !== 404 && code !== 403) {
      console.warn(`[graph] M365 group ${groupId} expansion failed:`, err)
    }
  }
  return members
}

async function expandSpGroup(
  webUrl: string,
  groupId: string,
  spToken: string
): Promise<Array<{ email: string; displayName: string }>> {
  if (!spToken || !groupId || !webUrl) return []

  const url =
    `${webUrl}/_api/web/sitegroups(${groupId})/users` +
    `?$select=Email,Title,LoginName&$top=500`

  try {
    const resp = await fetch(url, {
      headers: {
        Authorization: `Bearer ${spToken}`,
        Accept: 'application/json;odata=nometadata',
      },
      signal: AbortSignal.timeout(12000),
    })
    if (!resp.ok) return []
    const data = await resp.json() as { value?: Record<string, string>[] }

    return (data.value ?? [])
      .map((u) => ({
        email: (u.Email ?? '').toLowerCase(),
        displayName: u.Title ?? '',
        loginName: u.LoginName ?? '',
      }))
      .filter((u) => {
        if (!u.email) {
          // Try to extract from loginName: "i:0#.f|membership|user@domain.com"
          const m = u.loginName.match(/\|([^|]+@[^|]+)$/)
          if (m) u.email = m[1].toLowerCase()
        }
        // Skip system accounts
        return (
          u.email &&
          !u.loginName.startsWith('NT AUTHORITY') &&
          !u.loginName.startsWith('Everyone') &&
          !u.loginName.includes('sharepoint.com\\') &&
          !u.loginName.includes('spo-grid-all-users')
        )
      })
      .map((u) => ({ email: u.email, displayName: u.displayName || u.email }))
  } catch (err) {
    console.warn(`[sp] Site group ${groupId} at ${webUrl} expansion failed:`, err)
    return []
  }
}

// ─── Raw permission parsing ─────────────────────────────────────────────────────

function collectGroupIds(
  perm: Record<string, unknown>,
  m365: Set<string>,
  sp: Set<string>
): void {
  function checkIdentitySet(is: Record<string, unknown>) {
    const group = is.group as Record<string, string> | undefined
    if (group?.id) m365.add(group.id)
    const siteGroup = is.siteGroup as Record<string, string> | undefined
    if (siteGroup?.id) sp.add(siteGroup.id)
  }

  const grantedTo = (perm.grantedToV2 ?? perm.grantedTo) as Record<string, unknown> | undefined
  if (grantedTo) checkIdentitySet(grantedTo)

  const identities = (
    (perm.grantedToIdentitiesV2 ?? perm.grantedToIdentities) as
      | Record<string, unknown>[]
      | undefined
  ) ?? []
  for (const id of identities) checkIdentitySet(id)
}

function convertPermEntry(
  perm: Record<string, unknown>,
  graphSiteId: string,
  driveId: string,
  isInherited: boolean,
  m365Cache: Map<string, Array<{ email: string; displayName: string }>>,
  spCache: Map<string, Array<{ email: string; displayName: string }>>
): SitePermission[] {
  const permId = (perm.id as string) || ''
  const roles = (perm.roles as string[]) || []
  const permissionLevel = roleToLevel(roles)
  const results: SitePermission[] = []

  // Sharing link (anonymous / org-wide)
  const link = perm.link as Record<string, unknown> | undefined
  if (link) {
    results.push({
      msPermissionId: permId,
      principalType: 'anyone',
      email: '',
      displayName:
        (link.scope as string) === 'anonymous' ? 'Anonymous link' : 'Organization link',
      permissionLevel,
      isInherited,
      siteId: graphSiteId,
      driveId,
    })
    return results
  }

  // Process an identitySet → push expanded individual permissions
  function processIdentitySet(
    identitySet: Record<string, unknown>,
    idSuffix: string
  ) {
    // Direct AAD user
    const user = identitySet.user as Record<string, string> | undefined
    if (user) {
      results.push({
        msPermissionId: `${permId}${idSuffix}`,
        principalType: 'user',
        email: (user.email || '').toLowerCase(),
        displayName: user.displayName || '',
        permissionLevel,
        isInherited,
        siteId: graphSiteId,
        driveId,
      })
      return
    }

    // SharePoint site user (loginName format)
    const siteUser = identitySet.siteUser as Record<string, string> | undefined
    if (siteUser) {
      const email =
        (siteUser.email || '').toLowerCase() ||
        emailFromLoginName(siteUser.loginName || '')
      results.push({
        msPermissionId: `${permId}${idSuffix}`,
        principalType: 'user',
        email,
        displayName: siteUser.displayName || '',
        permissionLevel,
        isInherited,
        siteId: graphSiteId,
        driveId,
      })
      return
    }

    // M365 Group — expand to individual members
    const group = identitySet.group as Record<string, string> | undefined
    if (group?.id) {
      const members = m365Cache.get(group.id) ?? []
      if (members.length > 0) {
        for (const m of members) {
          results.push({
            msPermissionId: `${permId}${idSuffix}_m365_${m.email}`,
            principalType: 'user',
            email: m.email,
            displayName: m.displayName,
            permissionLevel,
            isInherited,
            siteId: graphSiteId,
            driveId,
          })
        }
      } else {
        // Keep the group as-is if expansion failed (at least we know about it)
        results.push({
          msPermissionId: `${permId}${idSuffix}`,
          principalType: 'group',
          email: (group.email || '').toLowerCase(),
          displayName: group.displayName || '',
          permissionLevel,
          isInherited,
          siteId: graphSiteId,
          driveId,
        })
      }
      return
    }

    // SharePoint site group — expand to individual members
    const siteGroup = identitySet.siteGroup as Record<string, string> | undefined
    if (siteGroup?.id) {
      const members = spCache.get(siteGroup.id) ?? []
      if (members.length > 0) {
        for (const m of members) {
          results.push({
            msPermissionId: `${permId}${idSuffix}_spg_${m.email}`,
            principalType: 'user',
            email: m.email,
            displayName: m.displayName,
            permissionLevel,
            isInherited,
            siteId: graphSiteId,
            driveId,
          })
        }
      } else {
        // Keep group-level record if expansion returned nothing
        results.push({
          msPermissionId: `${permId}${idSuffix}`,
          principalType: 'group',
          email: '',
          displayName: siteGroup.displayName || siteGroup.loginName || '',
          permissionLevel,
          isInherited,
          siteId: graphSiteId,
          driveId,
        })
      }
      return
    }
  }

  // Single grantee (grantedToV2 preferred)
  const grantedTo =
    (perm.grantedToV2 as Record<string, unknown>) ||
    (perm.grantedTo as Record<string, unknown>)
  if (grantedTo) {
    processIdentitySet(grantedTo, '')
  }

  // Multiple grantees (grantedToIdentitiesV2 preferred)
  const identities =
    ((perm.grantedToIdentitiesV2 ?? perm.grantedToIdentities) as
      | Record<string, unknown>[]
      | undefined) ?? []
  for (let i = 0; i < identities.length; i++) {
    processIdentitySet(identities[i], `:${i}`)
  }

  return results
}

// ─── Helpers ────────────────────────────────────────────────────────────────────

function roleToLevel(roles: string[]): 'owner' | 'write' | 'read' {
  if (roles.includes('owner')) return 'owner'
  if (roles.includes('write')) return 'write'
  return 'read'
}

function emailFromLoginName(loginName: string): string {
  const m = loginName.match(/\|([^|]+@[^|]+)$/)
  return m ? m[1].toLowerCase() : ''
}
