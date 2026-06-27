import { Client } from '@microsoft/microsoft-graph-client'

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

export async function getSites(client: Client): Promise<Site[]> {
  const response = await client.api('/sites').query('search=*').get()
  return (response.value ?? []).map((site: Record<string, unknown>) => ({
    id: site.id as string,
    displayName: (site.displayName as string) || '',
    webUrl: (site.webUrl as string) || '',
  }))
}

export async function getSitePermissions(
  client: Client,
  siteId: string
): Promise<SitePermission[]> {
  console.log(`[graph] getSitePermissions called → siteId=${siteId}`)
  const permissions: SitePermission[] = []

  let drives: Record<string, unknown>[] = []
  try {
    const drivesResponse = await client.api(`/sites/${siteId}/drives`).get()
    drives = drivesResponse.value ?? []
    console.log(`[graph] siteId=${siteId} → ${drives.length} drives`)
  } catch (err) {
    console.error(`[graph] failed to get drives for siteId=${siteId}:`, err)
    return permissions
  }

  for (const drive of drives) {
    const driveId = drive.id as string
    const driveName = (drive.name as string) || driveId
    try {
      const permsResponse = await client
        .api(`/drives/${driveId}/root/permissions`)
        .get()

      const rawEntries: Record<string, unknown>[] = permsResponse.value ?? []
      console.log(`[graph]   drive "${driveName}" (${driveId}): ${rawEntries.length} raw permission entries`)

      if (rawEntries.length > 0) {
        console.log(`[graph]   first ${Math.min(3, rawEntries.length)} raw entries:`,
          JSON.stringify(rawEntries.slice(0, 3), null, 2))
      }

      for (const perm of rawEntries) {
        const extracted = extractPermissions(
          perm as Record<string, unknown>,
          siteId,
          driveId
        )
        if (extracted.length === 0) {
          console.log(`[graph]   WARNING: entry produced 0 permissions:`, JSON.stringify(perm))
        }
        permissions.push(...extracted)
      }

      console.log(`[graph]   drive "${driveName}": ${permissions.length} total extracted so far`)
    } catch (err) {
      console.error(`[graph]   failed to get permissions for drive ${driveId}:`, err)
    }
  }

  return permissions
}

export async function getUsers(client: Client): Promise<GraphUser[]> {
  const response = await client
    .api('/users')
    .select('id,displayName,mail,accountEnabled,userType')
    .get()

  return (response.value ?? []).map((u: Record<string, unknown>) => ({
    id: u.id as string,
    displayName: (u.displayName as string) || '',
    mail: (u.mail as string) || '',
    accountEnabled: (u.accountEnabled as boolean) !== false,
    userType: (u.userType as string) || 'Member',
  }))
}

// ─── Permission extraction helpers ───────────────────────────────────────────

function roleToLevel(roles: string[]): 'owner' | 'write' | 'read' {
  if (roles.includes('owner')) return 'owner'
  if (roles.includes('write')) return 'write'
  return 'read'
}

// SharePoint loginName format: "i:0#.f|membership|user@contoso.com"
function emailFromLoginName(loginName: string): string {
  const m = loginName.match(/\|([^|]+@[^|]+)$/)
  return m ? m[1].toLowerCase() : ''
}

function extractPermissions(
  perm: Record<string, unknown>,
  siteId: string,
  driveId: string
): SitePermission[] {
  const permId = (perm.id as string) || ''
  const roles = (perm.roles as string[]) || []
  const permissionLevel = roleToLevel(roles)
  const isInherited = !!(perm.inheritedFrom)
  const results: SitePermission[] = []

  // Sharing link — anonymous or org-wide
  const link = perm.link as Record<string, unknown> | undefined
  if (link) {
    results.push({
      msPermissionId: permId,
      principalType: 'anyone',
      email: '',
      displayName:
        (link.scope as string) === 'anonymous'
          ? 'Anonymous link'
          : 'Organization link',
      permissionLevel,
      isInherited,
      siteId,
      driveId,
    })
    return results
  }

  // Single grantee — grantedToV2 (preferred) or legacy grantedTo
  const grantedTo =
    (perm.grantedToV2 as Record<string, unknown>) ||
    (perm.grantedTo as Record<string, unknown>)
  if (grantedTo) {
    const p = identitySetToPermission(
      permId,
      grantedTo,
      permissionLevel,
      isInherited,
      siteId,
      driveId
    )
    if (p) results.push(p)
  }

  // Multiple grantees — grantedToIdentitiesV2 (preferred) or legacy
  const identities = ((perm.grantedToIdentitiesV2 ??
    perm.grantedToIdentities) as Record<string, unknown>[] | undefined) ?? []
  for (let i = 0; i < identities.length; i++) {
    const p = identitySetToPermission(
      `${permId}:${i}`,
      identities[i],
      permissionLevel,
      isInherited,
      siteId,
      driveId
    )
    if (p) results.push(p)
  }

  return results
}

function identitySetToPermission(
  msPermissionId: string,
  identitySet: Record<string, unknown>,
  permissionLevel: 'owner' | 'write' | 'read',
  isInherited: boolean,
  siteId: string,
  driveId: string
): SitePermission | null {
  const base = { msPermissionId, permissionLevel, isInherited, siteId, driveId }

  // AAD user (direct user grant)
  const user = identitySet.user as Record<string, string> | undefined
  if (user) {
    return {
      ...base,
      principalType: 'user',
      email: (user.email || '').toLowerCase(),
      displayName: user.displayName || '',
    }
  }

  // AAD / M365 group
  const group = identitySet.group as Record<string, string> | undefined
  if (group) {
    return {
      ...base,
      principalType: 'group',
      email: (group.email || '').toLowerCase(),
      displayName: group.displayName || '',
    }
  }

  // SharePoint site user (individual — has loginName with embedded email)
  const siteUser = identitySet.siteUser as Record<string, string> | undefined
  if (siteUser) {
    const email =
      (siteUser.email || '').toLowerCase() ||
      emailFromLoginName(siteUser.loginName || '')
    return {
      ...base,
      principalType: 'user',
      email,
      displayName: siteUser.displayName || '',
    }
  }

  // SharePoint site group (Owners / Members / Visitors)
  const siteGroup = identitySet.siteGroup as Record<string, string> | undefined
  if (siteGroup) {
    return {
      ...base,
      principalType: 'group',
      email: '',
      displayName: siteGroup.displayName || siteGroup.loginName || '',
    }
  }

  return null
}
