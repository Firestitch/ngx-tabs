import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatIcon } from '@angular/material/icon';
import { MatTab, MatTabContent, MatTabGroup, MatTabLabel, MatTabLink, MatTabNav, MatTabNavPanel } from '@angular/material/tabs';

import { FsTabsAppearance } from '../../../../src/app/interfaces';
import { FsTabsHeaderNavDirective } from '../../../../src/app/directives/tabs-header-nav/tabs-header-nav.directive';
import { FsTabsHeaderTabGroupDirective } from '../../../../src/app/directives/tabs-header-tab-group/tabs-header-tab-group.directive';
import { FsTabsTabDirective } from '../../../../src/app/directives/tabs-tab/tabs-tab.directive';


@Component({
  selector: 'pill-tabs',
  templateUrl: './pill-tabs.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    FsTabsHeaderNavDirective,
    FsTabsHeaderTabGroupDirective,
    FsTabsTabDirective,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatIcon,
    MatTab,
    MatTabContent,
    MatTabGroup,
    MatTabLabel,
    MatTabLink,
    MatTabNav,
    MatTabNavPanel,
  ],
})
export class PillTabsComponent {

  public appearance = signal<FsTabsAppearance>('pill');
  public selectedTab = signal('models');
  public selectedLink = signal('tests');

  public tabs = [
    { name: 'all', label: 'All', icon: 'apps' },
    { name: 'models', label: 'Models', icon: 'category' },
    { name: 'handlers', label: 'Handlers', icon: 'alt_route' },
    { name: 'expressions', label: 'Expressions', icon: 'functions' },
    { name: 'operations', label: 'Operations', icon: 'bolt' },
    { name: 'apis', label: 'APIs', icon: 'api' },
    { name: 'permissions', label: 'Permissions', icon: 'lock' },
    { name: 'modernization', label: 'Modernization', icon: 'auto_awesome' },
    { name: 'tests', label: 'Tests', icon: 'science' },
    { name: 'reports', label: 'Reports', icon: 'bar_chart' },
  ];

  public shortTabs = this.tabs.slice(0, 3);
}
