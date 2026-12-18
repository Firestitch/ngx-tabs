import { Directive, Input, inject } from '@angular/core';

import { MatPaginatedTabHeader, MatTabNav } from '@angular/material/tabs';

import { FsTabsHeaderBaseDirective } from '../tabs-header-base/tabs-header-base';


@Directive({
  selector: 'mat-tab-nav-bar, [mat-tab-nav-bar], [matTabNavBar]',
  exportAs: 'fsTabsHeaderNav',
  host: {
    '[class.fs-tabs-vertical]': 'orientation === "vertical"',
    // A vertical bar keeps its own look whatever the appearance
    '[class.fs-tabs-pill]': 'pill() && orientation !== "vertical"',
  },
  standalone: true,
})
export class FsTabsHeaderNavDirective extends FsTabsHeaderBaseDirective {

  @Input()
  public orientation: 'horizontal' | 'vertical' = 'horizontal';

  private _tabNav = inject(MatTabNav, { optional: true });

  public getMatTabHeaderEl() {
    return this.element;
  }

  public getMatTabHeader(): MatPaginatedTabHeader {
    return this._tabNav;
  }

}
