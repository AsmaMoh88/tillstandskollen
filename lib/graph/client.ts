import { ClientSecretCredential } from '@azure/identity'
import { Client } from '@microsoft/microsoft-graph-client'
import { TokenCredentialAuthenticationProvider } from '@microsoft/microsoft-graph-client/authProviders/azureTokenCredentials'

export function getGraphClient(tenantId: string): Client {
  const credential = new ClientSecretCredential(
    tenantId,
    process.env.AZURE_AD_CLIENT_ID!,
    process.env.AZURE_AD_CLIENT_SECRET!
  )
  const authProvider = new TokenCredentialAuthenticationProvider(credential, {
    scopes: ['https://graph.microsoft.com/.default'],
  })
  return Client.initWithMiddleware({ authProvider })
}

// Separate SharePoint-scoped token for SharePoint REST API calls
export async function getSharePointToken(
  tenantId: string,
  spHostUrl: string // e.g. https://contoso.sharepoint.com
): Promise<string> {
  const credential = new ClientSecretCredential(
    tenantId,
    process.env.AZURE_AD_CLIENT_ID!,
    process.env.AZURE_AD_CLIENT_SECRET!
  )
  try {
    const token = await credential.getToken(`${spHostUrl}/.default`)
    return token?.token ?? ''
  } catch (err) {
    console.warn('[sp] Failed to get SharePoint token:', err)
    return ''
  }
}
