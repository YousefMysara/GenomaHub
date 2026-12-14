import { supabase } from './supabase'
import type { OrgType } from '../types/models'

export type ItemBehavior =
  | 'standard'
  | 'instrument'
  | 'chemical'
  | 'reagent'
  | 'consumable'
  | 'service'

export interface TaxonomyItemType {
  name: string
  behavior: ItemBehavior
}

export type CatalogTaxonomy = Record<string, TaxonomyItemType[]>

export const BEHAVIOR_OPTIONS: Array<{ value: ItemBehavior; label: string; shortLabel: string }> = [
  { value: 'standard', label: 'Standard (Lot + Expiry)', shortLabel: 'Standard' },
  { value: 'instrument', label: 'Instrument (Serial #, Qty=1, Accessories)', shortLabel: 'Instrument' },
  { value: 'chemical', label: 'Chemical (UOM, Purity, Hazmat, Storage)', shortLabel: 'Chemical' },
  { value: 'reagent', label: 'Reagent / Kit (UOM, Storage)', shortLabel: 'Reagent' },
  { value: 'consumable', label: 'Consumable (Packaging, Sterility)', shortLabel: 'Consumable' },
  { value: 'service', label: 'Software / Service (License, Delivery)', shortLabel: 'Service' },
]

export const DEFAULT_TAXONOMY: CatalogTaxonomy = {
  'Capital Equipment': [
    { name: 'Instrument', behavior: 'instrument' },
    { name: 'Spare Parts', behavior: 'standard' },
  ],
  Reagents: [
    { name: 'Kit', behavior: 'reagent' },
    { name: 'Chemical', behavior: 'chemical' },
    { name: 'Control', behavior: 'reagent' },
  ],
  Consumables: [
    { name: 'Labware', behavior: 'consumable' },
    { name: 'General', behavior: 'consumable' },
  ],
  Software: [{ name: 'License', behavior: 'service' }],
  Services: [
    { name: 'Maintenance', behavior: 'service' },
    { name: 'Training', behavior: 'service' },
  ],
}

export const ORG_TYPES: OrgType[] = [
  'Hospital',
  'Private Laboratory',
  'Research Center',
  'Academic',
]

export const DEFAULT_PAYMENT_TERMS =
  'Payment due within 30 days of invoice date.\nPlease remit wire transfer to: Genoma Diagnostic Solutions | Bank: Commercial International Bank (CIB) Egypt | Account: EGP-0102938475 | IBAN: EG380010000000000102938475'

export const DEFAULT_QUOTE_TERMS =
  'Standard delivery and installation terms apply. Warranty as per manufacturer guidelines.'

const VALID_BEHAVIORS = new Set<ItemBehavior>([
  'standard',
  'instrument',
  'chemical',
  'reagent',
  'consumable',
  'service',
])

export function inferBehaviorFromName(typeName: string | null | undefined): ItemBehavior {
  const n = (typeName || '').trim().toLowerCase()
  if (n === 'instrument') return 'instrument'
  if (n === 'chemical') return 'chemical'
  if (n === 'kit' || n === 'control') return 'reagent'
  if (n === 'labware' || n === 'general') return 'consumable'
  if (n === 'license' || n === 'maintenance' || n === 'training') return 'service'
  return 'standard'
}

export function cloneTaxonomy(taxonomy: CatalogTaxonomy): CatalogTaxonomy {
  const copy: CatalogTaxonomy = {}
  for (const [cat, types] of Object.entries(taxonomy)) {
    copy[cat] = types.map((t) => ({ name: t.name, behavior: t.behavior }))
  }
  return copy
}

export function parseTaxonomyFromSetting(rawValue: string | null | undefined): CatalogTaxonomy {
  if (!rawValue) return cloneTaxonomy(DEFAULT_TAXONOMY)
  try {
    const parsed = JSON.parse(rawValue) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return cloneTaxonomy(DEFAULT_TAXONOMY)
    }
    const clean: CatalogTaxonomy = {}
    for (const [cat, types] of Object.entries(parsed as Record<string, unknown>)) {
      const trimmedCat = cat.trim()
      if (!trimmedCat || !Array.isArray(types)) continue

      const seen = new Set<string>()
      const normalized: TaxonomyItemType[] = []

      for (const entry of types) {
        if (typeof entry === 'string') {
          const name = entry.trim()
          if (name && !seen.has(name.toLowerCase())) {
            seen.add(name.toLowerCase())
            normalized.push({ name, behavior: inferBehaviorFromName(name) })
          }
        } else if (entry && typeof entry === 'object' && 'name' in entry) {
          const obj = entry as { name?: unknown; behavior?: unknown }
          const name = typeof obj.name === 'string' ? obj.name.trim() : ''
          if (name && !seen.has(name.toLowerCase())) {
            seen.add(name.toLowerCase())
            const behavior =
              typeof obj.behavior === 'string' && VALID_BEHAVIORS.has(obj.behavior as ItemBehavior)
                ? (obj.behavior as ItemBehavior)
                : inferBehaviorFromName(name)
            normalized.push({ name, behavior })
          }
        }
      }

      clean[trimmedCat] = normalized
    }
    return Object.keys(clean).length > 0 ? clean : cloneTaxonomy(DEFAULT_TAXONOMY)
  } catch {
    return cloneTaxonomy(DEFAULT_TAXONOMY)
  }
}

export function getTaxonomyCategories(taxonomy: CatalogTaxonomy): string[] {
  return Object.keys(taxonomy)
}

export function getCategoryTypeNames(taxonomy: CatalogTaxonomy, category: string): string[] {
  return (taxonomy[category] || []).map((t) => t.name)
}

export function getAllTaxonomyTypes(taxonomy: CatalogTaxonomy): string[] {
  return Array.from(new Set(Object.values(taxonomy).flat().map((t) => t.name)))
}

export function getItemBehavior(
  itemType: string | null | undefined,
  taxonomy: CatalogTaxonomy = DEFAULT_TAXONOMY
): ItemBehavior {
  if (!itemType) return 'standard'
  const target = itemType.trim().toLowerCase()
  for (const types of Object.values(taxonomy)) {
    const match = types.find((t) => t.name.toLowerCase() === target)
    if (match) return match.behavior
  }
  return inferBehaviorFromName(itemType)
}

export function isSerialTrackedType(
  itemType: string | null | undefined,
  taxonomy: CatalogTaxonomy = DEFAULT_TAXONOMY
): boolean {
  return getItemBehavior(itemType, taxonomy) === 'instrument'
}

export function getTypeBadgeClass(
  itemType: string | null | undefined,
  taxonomy: CatalogTaxonomy = DEFAULT_TAXONOMY
): string {
  const behavior = getItemBehavior(itemType, taxonomy)
  if (behavior === 'instrument') return 'badge-equipment'
  if (behavior === 'service') return 'badge-info'
  return 'badge-kit'
}

export interface FormCapabilities {
  isInstrument: boolean
  showUom: boolean
  showChemicalFields: boolean
  showStorage: boolean
  showPackaging: boolean
  showSterility: boolean
  showLicenseType: boolean
  showDeliveryMethod: boolean
}

export function getFormCapabilities(
  itemType: string | null | undefined,
  category: string | null | undefined,
  taxonomy: CatalogTaxonomy = DEFAULT_TAXONOMY
): FormCapabilities {
  const behavior = getItemBehavior(itemType, taxonomy)
  return {
    isInstrument: behavior === 'instrument',
    showUom: behavior === 'chemical' || behavior === 'reagent',
    showChemicalFields: behavior === 'chemical',
    showStorage:
      behavior === 'chemical' ||
      behavior === 'reagent' ||
      (category || '').trim().toLowerCase() === 'reagents',
    showPackaging: behavior === 'consumable',
    showSterility: behavior === 'consumable',
    showLicenseType: behavior === 'service',
    showDeliveryMethod: behavior === 'service',
  }
}

export async function fetchCatalogTaxonomy(): Promise<CatalogTaxonomy> {
  const { data } = await supabase
    .from('settings')
    .select('value')
    .eq('key', 'catalog_taxonomy')
    .maybeSingle()
  return parseTaxonomyFromSetting(data?.value)
}

export async function saveCatalogTaxonomy(taxonomy: CatalogTaxonomy): Promise<void> {
  const { error } = await supabase
    .from('settings')
    .upsert([{ key: 'catalog_taxonomy', value: JSON.stringify(taxonomy) }])
  if (error) throw error
}
