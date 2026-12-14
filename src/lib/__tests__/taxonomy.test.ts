import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TAXONOMY,
  getAllTaxonomyTypes,
  getCategoryTypeNames,
  getFormCapabilities,
  getItemBehavior,
  getTaxonomyCategories,
  getTypeBadgeClass,
  isSerialTrackedType,
  parseTaxonomyFromSetting,
  type CatalogTaxonomy,
} from '../taxonomy'

describe('Catalog Taxonomy helpers', () => {
  it('falls back to DEFAULT_TAXONOMY on null or invalid JSON', () => {
    expect(parseTaxonomyFromSetting(null)).toEqual(DEFAULT_TAXONOMY)
    expect(parseTaxonomyFromSetting('not-json')).toEqual(DEFAULT_TAXONOMY)
    expect(parseTaxonomyFromSetting('{}')).toEqual(DEFAULT_TAXONOMY)
  })

  it('parses, trims, and deduplicates legacy string[] categories and item types', () => {
    const raw = JSON.stringify({
      ' Molecular ': [' PCR Kit ', 'PCR Kit', 'Enzyme', 'Instrument'],
      Hardware: ['Sequencer'],
    })
    const parsed = parseTaxonomyFromSetting(raw)

    expect(getTaxonomyCategories(parsed)).toEqual(['Molecular', 'Hardware'])
    expect(getCategoryTypeNames(parsed, 'Molecular')).toEqual(['PCR Kit', 'Enzyme', 'Instrument'])
    expect(getAllTaxonomyTypes(parsed)).toEqual(['PCR Kit', 'Enzyme', 'Instrument', 'Sequencer'])
    expect(getItemBehavior('Instrument', parsed)).toBe('instrument')
    expect(getItemBehavior('Sequencer', parsed)).toBe('standard')
  })

  it('parses new { name, behavior }[] format and ignores invalid behaviors', () => {
    const raw = JSON.stringify({
      'Custom Lab': [
        { name: ' Sequencer ', behavior: 'instrument' },
        { name: 'Sequencer', behavior: 'reagent' }, // duplicate name ignored
        { name: 'Buffer', behavior: 'chemical' },
        { name: 'Assay', behavior: 'reagent' },
        { name: 'Tips', behavior: 'consumable' },
        { name: 'Calibration', behavior: 'service' },
        { name: 'Starter Pack', behavior: 'invalid_behavior' },
      ],
    })
    const parsed = parseTaxonomyFromSetting(raw)

    expect(getCategoryTypeNames(parsed, 'Custom Lab')).toEqual([
      'Sequencer',
      'Buffer',
      'Assay',
      'Tips',
      'Calibration',
      'Starter Pack',
    ])
    expect(getItemBehavior('Sequencer', parsed)).toBe('instrument')
    expect(getItemBehavior('Buffer', parsed)).toBe('chemical')
    expect(getItemBehavior('Assay', parsed)).toBe('reagent')
    expect(getItemBehavior('Tips', parsed)).toBe('consumable')
    expect(getItemBehavior('Calibration', parsed)).toBe('service')
    expect(getItemBehavior('Starter Pack', parsed)).toBe('standard')
  })

  it('drives serial tracking and badge classes from ItemBehavior presets', () => {
    const customTaxonomy: CatalogTaxonomy = {
      Imaging: [{ name: 'Microscope', behavior: 'instrument' }],
      Solvents: [{ name: 'Ethanol', behavior: 'chemical' }],
      Kits: [{ name: 'qPCR MasterMix', behavior: 'reagent' }],
      Plastics: [{ name: '96-Well Plate', behavior: 'consumable' }],
      Support: [{ name: 'Annual PM', behavior: 'service' }],
      Other: [{ name: 'Bundle', behavior: 'standard' }],
    }

    expect(isSerialTrackedType('Microscope', customTaxonomy)).toBe(true)
    expect(isSerialTrackedType('Ethanol', customTaxonomy)).toBe(false)
    expect(isSerialTrackedType('qPCR MasterMix', customTaxonomy)).toBe(false)
    expect(isSerialTrackedType('96-Well Plate', customTaxonomy)).toBe(false)
    expect(isSerialTrackedType('Annual PM', customTaxonomy)).toBe(false)
    expect(isSerialTrackedType('Bundle', customTaxonomy)).toBe(false)

    expect(getTypeBadgeClass('Microscope', customTaxonomy)).toBe('badge-equipment')
    expect(getTypeBadgeClass('Annual PM', customTaxonomy)).toBe('badge-info')
    expect(getTypeBadgeClass('Ethanol', customTaxonomy)).toBe('badge-kit')
    expect(getTypeBadgeClass('qPCR MasterMix', customTaxonomy)).toBe('badge-kit')
    expect(getTypeBadgeClass('96-Well Plate', customTaxonomy)).toBe('badge-kit')
    expect(getTypeBadgeClass('Bundle', customTaxonomy)).toBe('badge-kit')
  })

  it('returns accurate form capabilities for all 6 ItemBehavior presets', () => {
    const customTaxonomy: CatalogTaxonomy = {
      Imaging: [{ name: 'Microscope', behavior: 'instrument' }],
      Solvents: [{ name: 'Ethanol', behavior: 'chemical' }],
      Kits: [{ name: 'qPCR MasterMix', behavior: 'reagent' }],
      Plastics: [{ name: '96-Well Plate', behavior: 'consumable' }],
      Support: [{ name: 'Annual PM', behavior: 'service' }],
      Other: [{ name: 'Bundle', behavior: 'standard' }],
    }

    expect(getFormCapabilities('Microscope', 'Imaging', customTaxonomy)).toEqual({
      isInstrument: true,
      showUom: false,
      showChemicalFields: false,
      showStorage: false,
      showPackaging: false,
      showSterility: false,
      showLicenseType: false,
      showDeliveryMethod: false,
    })

    expect(getFormCapabilities('Ethanol', 'Solvents', customTaxonomy)).toEqual({
      isInstrument: false,
      showUom: true,
      showChemicalFields: true,
      showStorage: true,
      showPackaging: false,
      showSterility: false,
      showLicenseType: false,
      showDeliveryMethod: false,
    })

    expect(getFormCapabilities('qPCR MasterMix', 'Kits', customTaxonomy)).toEqual({
      isInstrument: false,
      showUom: true,
      showChemicalFields: false,
      showStorage: true,
      showPackaging: false,
      showSterility: false,
      showLicenseType: false,
      showDeliveryMethod: false,
    })

    expect(getFormCapabilities('96-Well Plate', 'Plastics', customTaxonomy)).toEqual({
      isInstrument: false,
      showUom: false,
      showChemicalFields: false,
      showStorage: false,
      showPackaging: true,
      showSterility: true,
      showLicenseType: false,
      showDeliveryMethod: false,
    })

    expect(getFormCapabilities('Annual PM', 'Support', customTaxonomy)).toEqual({
      isInstrument: false,
      showUom: false,
      showChemicalFields: false,
      showStorage: false,
      showPackaging: false,
      showSterility: false,
      showLicenseType: true,
      showDeliveryMethod: true,
    })

    expect(getFormCapabilities('Bundle', 'Other', customTaxonomy)).toEqual({
      isInstrument: false,
      showUom: false,
      showChemicalFields: false,
      showStorage: false,
      showPackaging: false,
      showSterility: false,
      showLicenseType: false,
      showDeliveryMethod: false,
    })

    // Storage also shows when category is 'Reagents' even on standard behavior
    expect(getFormCapabilities('Bundle', 'Reagents', customTaxonomy).showStorage).toBe(true)
  })
})
