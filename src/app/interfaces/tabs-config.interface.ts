// How a horizontal tab bar is drawn: Material's underline under the open tab,
// or the tabs in a rounded track with the open one a raised pill
export type FsTabsAppearance = 'underline' | 'pill';

export interface IFsTabsConfig {
  mobileBreakpoint?: number;
  mobileSticky?: boolean;
  appearance?: FsTabsAppearance;
}
