import Papa from 'papaparse';
import { Lab, deltaE00, hexToLab, calculateConfidence, Undertone } from './color';

/**
 * Raw shade data from CSV
 */
export interface ShadeRow {
  brand: string;
  range: string;
  shade: string;
  hex: string;
  undertone: string;
  depth: string;
}

/**
 * Processed shade with computed Lab values
 */
export interface Shade extends ShadeRow {
  lab: Lab;
  undertone: Undertone;
}

/**
 * Result of shade matching
 */
export interface MatchResult {
  brand: string;
  range: string;
  shade: string;
  hex: string;
  undertone: Undertone;
  depth: string;
  deltaE: number;
  confidence: number;
}

/**
 * Options for shade matching
 */
export interface MatchOptions {
  brands?: string[];
  topN?: number;
  userUndertone?: Undertone;
  undertonePenalty?: 'off' | 'medium' | 'strong';
}

/**
 * Normalizes undertone string to canonical form
 */
const normalizeUndertone = (undertone: string): Undertone => {
  const normalized = undertone.toLowerCase().trim();
  
  if (normalized.includes('cool')) return 'cool';
  if (normalized.includes('warm')) return 'warm';
  if (normalized.includes('olive')) return 'olive';
  
  return 'neutral';
};

/**
 * Normalizes depth string (keeps original casing but trims)
 */
const normalizeDepth = (depth: string): string => {
  return depth.trim();
};

/**
 * Loads and processes foundation shades from CSV
 */
export const loadShades = async (): Promise<Shade[]> => {
  try {
    const response = await fetch('/shades.csv');
    const csvText = await response.text();
    
    const parsed = Papa.parse(csvText, {
      header: true,
      dynamicTyping: false,
      skipEmptyLines: true
    });

    // PapaParse returns `data` as `any[]`.  Cast after basic filtering to
    // satisfy TypeScript without relying on generics that PapaParse’s
    // typings don’t currently support.
    const rows = (parsed.data as any[])
      .filter(Boolean) as ShadeRow[];
    
    // Process each row to add Lab values and normalize fields
    return rows.map(row => {
      const lab = hexToLab(row.hex);
      
      return {
        ...row,
        lab,
        undertone: normalizeUndertone(row.undertone),
        depth: normalizeDepth(row.depth)
      };
    });
  } catch (error) {
    console.error('Error loading shades:', error);
    return [];
  }
};

/**
 * Gets unique list of brands from shades
 */
export const getBrands = (shades: Shade[]): string[] => {
  const brandSet = new Set<string>();
  
  shades.forEach(shade => {
    brandSet.add(shade.brand);
  });
  
  return Array.from(brandSet).sort();
};

/**
 * Matches user's skin Lab values against foundation shades
 * 
 * @param userLab User's skin Lab values
 * @param shades Array of foundation shades
 * @param options Optional matching options (brands to filter, number of top results)
 * @returns Array of matching results sorted by deltaE (best matches first)
 */
export const matchShades = (
  userLab: Lab,
  shades: Shade[],
  options?: MatchOptions
): MatchResult[] => {
  const { brands, topN = 5, userUndertone, undertonePenalty = 'medium' } = options || {};
  
  // Filter by brands if specified
  let filteredShades = shades;
  if (brands && brands.length > 0) {
    filteredShades = shades.filter(shade => brands.includes(shade.brand));
  }
  
  // Calculate deltaE for each shade
  const results = filteredShades.map(shade => {
    let deltaE = deltaE00(userLab, shade.lab);

    // Undertone-aware adjustment
    if (undertonePenalty !== 'off' && userUndertone) {
      const su = shade.undertone;
      let penalty = 0;
      const strength = undertonePenalty === 'strong' ? 1.5 : 1; // scale factor

      if (su === userUndertone) penalty = 0;
      else if (su === 'neutral') penalty = 0.8 * strength;
      else if (userUndertone === 'olive') {
        // Olive closer to warm than cool (neutral handled above)
        penalty = su === 'warm' ? 0.8 * strength : 2.5 * strength;
      } else if (userUndertone === 'warm') {
        // Prefer olive slightly over cool (neutral handled above)
        penalty = su === 'olive' ? 0.8 * strength : 3.0 * strength;
      } else if (userUndertone === 'cool') {
        // Neutral handled above; penalize others strongly
        penalty = 3.0 * strength;
      } else {
        // neutral user: small penalty for non-neutral shades (neutral handled above)
        penalty = 0.8 * strength;
      }

      deltaE += penalty;
    }

    const confidence = calculateConfidence(deltaE);
    
    return {
      brand: shade.brand,
      range: shade.range,
      shade: shade.shade,
      hex: shade.hex,
      undertone: shade.undertone,
      depth: shade.depth,
      deltaE,
      confidence
    };
  });
  
  // Sort by deltaE (ascending) and take top N
  return results
    .sort((a, b) => a.deltaE - b.deltaE)
    .slice(0, topN);
};
