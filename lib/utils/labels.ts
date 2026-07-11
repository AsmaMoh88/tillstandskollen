export const FLAG_TYPE_LABEL: Record<string, string> = {
  disabled_user_access: 'Inaktivt konto med åtkomst',
  former_employee:      'Tidigare anställd med åtkomst',
  orphaned_permission:  'Föräldralös behörighet',
  stale_guest_access:   'Inaktiv gäst',
  guest_access:         'Extern gäst med åtkomst',
  broken_inheritance:   'Bruten arv',
  over_privileged:      'Överdriven behörighet',
  external_sharing:     'Extern delning',
}

export const SEVERITY_LABEL: Record<string, string> = {
  critical: 'Kritisk',
  high:     'Hög',
  medium:   'Medel',
  low:      'Låg',
}
