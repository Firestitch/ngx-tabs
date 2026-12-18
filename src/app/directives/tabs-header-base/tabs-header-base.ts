import {
  AfterViewInit, Directive, ElementRef, Input, NgZone, OnDestroy, OnInit, Renderer2,
  computed, inject, input,
} from '@angular/core';

import { BreakpointObserver } from '@angular/cdk/layout';
import { MatPaginatedTabHeader } from '@angular/material/tabs';

import { Observable, Subject, fromEvent, merge } from 'rxjs';
import { filter, map, switchMap, take, takeUntil, tap } from 'rxjs/operators';

import { FS_TABS_CONFIG } from '../../fs-tabs-config.provider';
import { FsTabsAppearance, IFsTabsConfig } from '../../interfaces/tabs-config.interface';

// How far a press moves before it is a drag of the bar rather than a click on a tab
const DRAG_THRESHOLD = 6;
// A drag that stood still this long before it let go lands where it is, with no glide
const GLIDE_STALE_MS = 60;
// How much of its speed a glide keeps every 16ms, and the speed (px/ms) it stops under
const GLIDE_FRICTION = 0.94;
const GLIDE_MIN_SPEED = 0.03;
// How long after the last wheel turn the bar goes back to animating the arrows' moves
const WHEEL_IDLE_MS = 200;
// Firefox reports a wheel turn in lines, and a page turn in pages, not pixels
const WHEEL_LINE_PX = 40;

@Directive()
export abstract class FsTabsHeaderBaseDirective implements AfterViewInit, OnDestroy, OnInit {

  @Input() public mobileSticky;

  // The bar's own appearance, or the app's from FsTabsModule.forRoot() when unset
  public appearance = input<FsTabsAppearance>();

  public pill = computed(() => (this.appearance() ?? this._tabsConfig.appearance) === 'pill');

  private _destroy$ = new Subject<void>();
  private _tabsConfig: IFsTabsConfig = inject(FS_TABS_CONFIG);
  private _renderer = inject(Renderer2);
  private _breakpointObserver = inject(BreakpointObserver);
  private _ngZone = inject(NgZone);
  private _el = inject(ElementRef);
  private _suppressClick = false;
  private _glideFrame: number = null;
  private _wheelTimer: ReturnType<typeof setTimeout> = null;

  public ngOnInit(): void {
    if(this.mobileSticky === undefined) {
      this.mobileSticky = this._tabsConfig.mobileSticky;
    }
  }

  public get element() {
    return this._el.nativeElement;
  }

  public get destroy$(): Observable<any> {
    return this._destroy$.asObservable();
  }

  public ngAfterViewInit(): void {
    if (this.getMatTabHeaderEl()) {
      this._ngZone.runOutsideAngular(() => {
        this._listenWidthChanges();
        this._listenScrollGestures();
      });
    }
  }

  public ngOnDestroy(): void {
    cancelAnimationFrame(this._glideFrame);
    clearTimeout(this._wheelTimer);
    this._destroy$.next(null);
    this._destroy$.complete();
  }

  private _listenWidthChanges(): void {
    this._breakpointObserver.observe([
      `(min-width: ${this._tabsConfig.mobileBreakpoint}px)`,
    ])
      .pipe(
        map((state) => !state.matches),
        tap((isMobile: boolean) => this._updateStickyPosition(isMobile)),
        takeUntil(this._destroy$),
      )
      .subscribe();
  }

  private _updateStickyPosition(mobileMode: boolean): void {
    if(this.mobileSticky) {
      if (mobileMode) {
        this._renderer.addClass(this.getMatTabHeaderEl(), 'fs-tabs-sticky');
      } else {
        this._renderer.removeClass(this.getMatTabHeaderEl(), 'fs-tabs-sticky');
      }
    }
  }

  // Tabs that run past the bar scroll under a drag (mouse, finger or pen) and the
  // wheel, besides the arrows. They move through Material's own scroll distance, so
  // the arrows, the fades and scrolling a picked tab into view all carry on as they
  // were, from wherever the drag or the wheel left the bar.
  private _listenScrollGestures(): void {
    const header = this.getMatTabHeader();
    if (!header) {
      return;
    }

    const container = header._tabListContainer.nativeElement;
    this._renderer.addClass(this.getMatTabHeaderEl(), 'fs-tabs-scrollable');

    merge(
      fromEvent<WheelEvent>(container, 'wheel', { passive: false })
        .pipe(tap((event) => this._wheel(event))),
      fromEvent<PointerEvent>(container, 'pointerdown')
        .pipe(
          tap(() => this._stopGlide()),
          filter((event) => this._canDrag(event)),
          switchMap((event) => this._drag(event)),
        ),
      // A tab is a link: a mouse drag would otherwise pick it up as a dragged URL
      fromEvent<DragEvent>(container, 'dragstart')
        .pipe(tap((event) => event.preventDefault())),
      // The click a drag ends with is the drag's, not a pick of the tab under it
      fromEvent<MouseEvent>(container, 'click', { capture: true })
        .pipe(
          filter(() => this._suppressClick),
          tap((event) => {
            event.preventDefault();
            event.stopPropagation();
          }),
        ),
    )
      .pipe(takeUntil(this._destroy$))
      .subscribe();
  }

  private _canDrag(event: PointerEvent): boolean {
    return event.isPrimary
      && (event.pointerType !== 'mouse' || event.button === 0)
      && this.getMatTabHeader()._showPaginationControls;
  }

  // The bar follows the pointer from the press until it lets go, then glides on at
  // the speed it was thrown, with no snapping to a tab
  private _drag(down: PointerEvent): Observable<PointerEvent> {
    const header = this.getMatTabHeader();
    const start = header.scrollDistance;
    const direction = header._getLayoutDirection() === 'rtl' ? 1 : -1;
    const sample = { time: down.timeStamp, distance: start, speed: 0 };
    let dragging = false;

    const release$ = merge(
      fromEvent<PointerEvent>(document, 'pointerup'),
      fromEvent<PointerEvent>(document, 'pointercancel'),
    )
      .pipe(
        filter((event) => event.pointerId === down.pointerId),
        take(1),
        tap((event) => dragging && this._endDrag(event, sample)),
      );

    return fromEvent<PointerEvent>(document, 'pointermove')
      .pipe(
        filter((event) => event.pointerId === down.pointerId),
        tap((event) => {
          const moved = event.clientX - down.clientX;
          if (!dragging && Math.abs(moved) >= DRAG_THRESHOLD) {
            dragging = true;
            this._beginDrag();
          }

          if (dragging) {
            this._scrollTo(start + moved * direction);
            this._trackSpeed(sample, event.timeStamp, header.scrollDistance);
          }
        }),
        takeUntil(release$),
      );
  }

  private _beginDrag(): void {
    // A mouse press may have started selecting a label before it moved far enough
    window.getSelection()?.removeAllRanges();
    this._renderer.addClass(this.getMatTabHeaderEl(), 'fs-tabs-dragging');
  }

  private _endDrag(event: PointerEvent, sample: { time: number; speed: number }): void {
    // Cleared after the click that follows a mouse release has come and gone; a
    // finger that moved gets no click to swallow
    this._suppressClick = true;
    setTimeout(() => this._suppressClick = false);

    const stale = event.type === 'pointercancel' || event.timeStamp - sample.time > GLIDE_STALE_MS;
    this._glide(stale ? 0 : sample.speed);
  }

  // The speed is smoothed over the last few moves, so one jittery move at release
  // does not decide how far the bar glides
  private _trackSpeed(
    sample: { time: number; distance: number; speed: number },
    time: number,
    distance: number,
  ): void {
    const elapsed = time - sample.time;
    if (elapsed > 0) {
      const speed = (distance - sample.distance) / elapsed;
      sample.speed = sample.speed * 0.2 + speed * 0.8;
      sample.time = time;
      sample.distance = distance;
    }
  }

  private _glide(speed: number): void {
    let last = performance.now();
    const step = (now: number) => {
      const elapsed = now - last;
      last = now;
      speed *= Math.pow(GLIDE_FRICTION, elapsed / 16);

      const moved = this._scrollTo(this.getMatTabHeader().scrollDistance + speed * elapsed);
      if (moved && Math.abs(speed) >= GLIDE_MIN_SPEED) {
        this._glideFrame = requestAnimationFrame(step);
      } else {
        this._stopGlide();
      }
    };

    this._glideFrame = requestAnimationFrame(step);
  }

  private _stopGlide(): void {
    cancelAnimationFrame(this._glideFrame);
    this._glideFrame = null;
    this._renderer.removeClass(this.getMatTabHeaderEl(), 'fs-tabs-dragging');
  }

  // A vertical wheel turn scrolls the bar too, as there is nothing else it could
  // mean over a bar that only scrolls sideways. Once the bar reaches an end the
  // wheel is let through to scroll the page.
  private _wheel(event: WheelEvent): void {
    const header = this.getMatTabHeader();
    if (!header._showPaginationControls) {
      return;
    }

    this._stopGlide();
    const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
    const rtl = header._getLayoutDirection() === 'rtl';
    const delta = sideways ? event.deltaX * (rtl ? -1 : 1) : event.deltaY;
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? WHEEL_LINE_PX
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? header._tabListContainer.nativeElement.offsetWidth
        : 1;

    if (this._scrollTo(header.scrollDistance + delta * unit)) {
      event.preventDefault();
      this._renderer.addClass(this.getMatTabHeaderEl(), 'fs-tabs-wheeling');
      clearTimeout(this._wheelTimer);
      this._wheelTimer = setTimeout(() => {
        this._renderer.removeClass(this.getMatTabHeaderEl(), 'fs-tabs-wheeling');
      }, WHEEL_IDLE_MS);
    }
  }

  // Moves the bar and paints it at once, outside change detection, so it keeps up
  // with the pointer. Change detection runs only when an arrow turns on or off, the
  // one thing the template shows of where the bar is. Returns whether it moved.
  private _scrollTo(distance: number): boolean {
    const header = this.getMatTabHeader();
    const before = header.scrollDistance;
    const arrows = `${header._disableScrollBefore}${header._disableScrollAfter}`;

    header.scrollDistance = distance;
    header._updateTabScrollPosition();

    if (arrows !== `${header._disableScrollBefore}${header._disableScrollAfter}`) {
      this._ngZone.run(() => null);
    }

    return header.scrollDistance !== before;
  }

  public abstract getMatTabHeaderEl();

  public abstract getMatTabHeader(): MatPaginatedTabHeader;

}
