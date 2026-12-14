import type { ItemType, OrgType, ProductCategory } from '../types/models'

export const TAXONOMY: Record<ProductCategory, ItemType[]> = {
  'Capital Equipment': ['Instrument', 'Spare Parts'],
  Reagents: ['Kit', 'Chemical', 'Control'],
  Consumables: ['Labware', 'General'],
  Software: ['License'],
  Services: ['Maintenance', 'Training'],
}

export const PRODUCT_CATEGORIES: ProductCategory[] = Object.keys(TAXONOMY) as ProductCategory[]
export const ALL_ITEM_TYPES: ItemType[] = Object.values(TAXONOMY).flat()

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
