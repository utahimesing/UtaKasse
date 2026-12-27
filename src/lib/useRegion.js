import { createContext, useContext } from 'react';
import { regionOf } from './region.js';

/** 目前畫面用哪個場次的幣別與時區。App 放營業中的場次；訂單頁、報表頁換成正在看的場次 */
export const RegionContext = createContext(regionOf(null));

export function useRegion() {
  return useContext(RegionContext);
}
