/**
 * The app's one side-panel layout, used by Review, Add word / Word page and
 * Practice so the three behave the same. The layout owns the frame; a page
 * only supplies `sections` (an icon, a label, a counter and the content).
 *
 * Desktop: a panel docked to the left edge of the window, from under the
 * `AppHeader` to the bottom (or to the `footer` bar). The collapse button is
 * always its first control. Collapsed, it narrows to an icon rail with one
 * button per section: `filledIcon` replaces `icon` when the section holds a
 * value (`filled`), and `count` shows as a small badge — so a hidden value is
 * still visible. A click on a rail button expands the panel, scrolls to that
 * section, and moves focus to `focusSelector` if the section has one.
 *
 * Below 920px (`useIsMobile`) the panel is not on the page at all. A
 * `SidebarTrigger` placed by the page opens it as a slide-in menu (`Sheet`,
 * from the left: focus trap, Escape and backdrop come with it). The panel
 * content renders once — in the aside or in the menu, never both — so every
 * control keeps one accessible name.
 *
 * `footer` is a bar fixed to the bottom of the window (on a phone, just above the bottom nav), over the full width
 * (the word editor's save bar). The layout measures it and ends the panel
 * above it, and adds a spacer of the same height so the last content is never
 * hidden behind it.
 *
 * Collapse state lives in `uiStore.sidebarCollapsed[id]`: session-scoped, not
 * persisted. Three widths: `narrow` (16rem), `wide` (24rem) and `fluid` (24rem, growing to 40rem on a big window); rail is 3.5rem.
 *
 * The content column lines up with the `AppHeader`'s content, which is centred in the whole window. The
 * column sits in the space right of the panel, so a plain `mx-auto` would centre it half the panel's
 * width too far right. `columnStyle` takes that half off its left margin (the panel's width differs
 * collapsed and open, so it is computed, not fixed); when the window is too narrow for any slack the
 * margin is 0 and the column fills the space.
 */
import {
    createContext,
    useCallback,
    useContext,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { CaretLeftIcon, CaretRightIcon, XIcon } from '@phosphor-icons/react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/lib/useMediaQuery';
import { useUiStore, type SidebarId } from '@/stores/uiStore';

export interface SidebarSection {
    id: string;
    /** Section heading, and the rail button's accessible name. */
    label: string;
    icon: ReactNode;
    /** Shown on the rail instead of `icon` when `filled`. */
    filledIcon?: ReactNode;
    filled?: boolean;
    /** Rail badge, shown when greater than 0 (for example the number of active filters). */
    count?: number;
    /** CSS selector inside the section: focused after a rail click expands the panel. */
    focusSelector?: string;
    /** Desktop and phone: the section sits at the bottom of the panel, under a title and a separator like the panel's own header. */
    pinBottom?: boolean;
    /** Inline with the heading, at the right end of its row (for example a "Clear" button). It does not take part in the heading's name. */
    headerAction?: ReactNode;
    content: ReactNode;
}

export interface SidebarLayoutProps {
    id: SidebarId;
    width?: 'narrow' | 'wide' | 'fluid';
    /** Accessible name of the panel and the title of the slide-in menu. */
    label: string;
    /** Icon before the panel title in the header row (accent colour). */
    labelIcon?: ReactNode;
    sections: SidebarSection[];
    /** Phone only: shown above the sections in the slide-in menu. */
    drawerTop?: ReactNode;
    /** Phone only: pinned to the bottom of the slide-in menu (the word editor's Delete). */
    drawerBottom?: ReactNode;
    /** Bar fixed to the bottom of the window, over the full width. */
    footer?: ReactNode;
    /**
     * Lay the footer out like the page: it starts after the panel and uses the same centered column, so
     * its right edge is the right edge of the content (Practice's Start / Save). Without it the footer
     * is the plain full-width strip of the word editor.
     */
    footerAligned?: boolean;
    /** Page title block: first in the content column, above `children`. */
    header?: ReactNode;
    /** Content column max width: `max-w-7xl` instead of `max-w-5xl`. */
    wide?: boolean;
    /** The content column is exactly the window height under the header, and the page's last child fills what is left (Words' table). */
    fillHeight?: boolean;
    children: ReactNode;
}

interface SidebarContextValue {
    isMobile: boolean;
    /** The page gave the layout at least one section. */
    hasPanel: boolean;
    open: boolean;
    setOpen: (open: boolean) => void;
    panelId: string;
    /** The width of the docked panel (the rail when collapsed): `0px` on a phone or with no panel. */
    panelPx: string;
    wide: boolean;
}

const SidebarContext = createContext<SidebarContextValue | null>(null);

export function useSidebar(): SidebarContextValue {
    const context = useContext(SidebarContext);
    if (!context) throw new Error('useSidebar must be used inside <SidebarLayout>');
    return context;
}

/**
 * For a bar that is fixed to the bottom of the window inside the layout (`StickyFooter`): where it starts, so
 * that it does not cover the docked panel, and the style that lines its content up with the content column.
 * null: no docked panel (outside a layout, on a phone, or with no section).
 */
export function useDockedPanel(): { left: string; columnStyle: CSSProperties } | null {
    const context = useContext(SidebarContext);
    if (!context || context.isMobile || !context.hasPanel) return null;
    return { left: context.panelPx, columnStyle: columnStyle(context.wide, context.panelPx) };
}

/** The button that opens the slide-in menu. Renders on a phone only, and only when the page has a panel. `label` is its accessible name; `children` is what shows. */
export function SidebarTrigger({
    label,
    className,
    active,
    children,
}: {
    label: string;
    className?: string;
    /** Marks the trigger as the current choice of a badge row (`data-active`; styled by `.chip`). */
    active?: boolean;
    children?: ReactNode;
}) {
    const { isMobile, hasPanel, open, setOpen, panelId } = useSidebar();
    if (!isMobile || !hasPanel) return null;
    return (
        <button
            type="button"
            className={className ?? 'icon-btn'}
            aria-label={label}
            aria-expanded={open}
            aria-controls={panelId}
            data-active={active || undefined}
            onClick={() => setOpen(true)}
        >
            {children}
        </button>
    );
}

/**
 * `fluid` starts at the `wide` size and grows on a big window until it meets the content column (the column is
 * centred in the window, so the space left of it is `(100vw - column) / 2`), up to 40rem. On a window of normal size
 * it is the same as `wide`; on a big one there is no gap between the panel and the column.
 */
const WIDTHS = {
    narrow: { px: '16rem', cls: 'w-64' },
    wide: { px: '24rem', cls: 'w-96' },
    fluid: { px: 'clamp(24rem, calc((100vw - 64rem) / 2), 40rem)', cls: '' },
} as const;
const RAIL_PX = '3.5rem';
/** The two content column widths (`max-w-5xl`, `max-w-7xl`), as lengths the margin can be computed from. */
const COLUMN_PX = { normal: '64rem', wide: '80rem' } as const;

/**
 * The content column's width limit and left margin: centred in the window, not in the space right of the
 * panel (`panelPx` wide; `0px` when there is no panel). Both `calc` parts need `100%` = the space right of
 * the panel, which is the column's container.
 */
function columnStyle(wide: boolean | undefined, panelPx: string): CSSProperties {
    const column = wide ? COLUMN_PX.wide : COLUMN_PX.normal;
    return { maxWidth: column, marginLeft: `max(0px, calc((100% - ${column}) / 2 - ${panelPx} / 2))` };
}

export function SidebarLayout({
    id,
    width = 'narrow',
    label,
    labelIcon,
    sections,
    drawerTop,
    drawerBottom,
    footer,
    footerAligned,
    header,
    wide,
    fillHeight,
    children,
}: SidebarLayoutProps) {
    const { t } = useTranslation();
    const isMobile = useIsMobile();
    const preference = useUiStore((s) => s.sidebarCollapsed[id]);
    const setSidebarCollapsed = useUiStore((s) => s.setSidebarCollapsed);
    // The stored preference only means "icon rail" on desktop: the phone menu is always full.
    const collapsed = preference && !isMobile;
    const [open, setOpen] = useState(false);
    const panelId = `sidebar-${id}`;
    const panelRef = useRef<HTMLElement>(null);
    const pendingFocus = useRef<{ sectionId: string; selector?: string } | null>(null);

    // The footer's height, measured: the phone layout grows when its reason text wraps.
    const footerRef = useRef<HTMLDivElement>(null);
    const [footerHeight, setFooterHeight] = useState(0);
    const hasFooter = footer !== undefined && footer !== null;
    useLayoutEffect(() => {
        const bar = footerRef.current;
        if (!bar) {
            setFooterHeight(0);
            return;
        }
        setFooterHeight(bar.offsetHeight);
        // Missing in jsdom: the height then stays 0, which is harmless there.
        if (typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => setFooterHeight(bar.offsetHeight));
        observer.observe(bar);
        return () => observer.disconnect();
    }, [hasFooter]);

    const setCollapsed = useCallback(
        (next: boolean) => setSidebarCollapsed(id, next),
        [id, setSidebarCollapsed],
    );

    // A rail click expands the panel; the section only exists after that render.
    useLayoutEffect(() => {
        if (collapsed || !pendingFocus.current) return;
        const { sectionId, selector } = pendingFocus.current;
        pendingFocus.current = null;
        const section = panelRef.current?.querySelector<HTMLElement>(`[data-section="${sectionId}"]`);
        section?.scrollIntoView?.({ block: 'nearest' });
        if (selector) section?.querySelector<HTMLElement>(selector)?.focus();
    }, [collapsed]);

    // A page can have a state with nothing to put in the panel: then there is no panel at all.
    const hasPanel = sections.length > 0;
    const panelPx = !isMobile && hasPanel ? (collapsed ? RAIL_PX : WIDTHS[width].px) : '0px';
    const column = columnStyle(wide, panelPx);
    const context = useMemo<SidebarContextValue>(
        () => ({ isMobile, hasPanel, open, setOpen, panelId, panelPx, wide: Boolean(wide) }),
        [isMobile, hasPanel, open, panelId, panelPx, wide],
    );

    // The panel's title (`label`) sits in the header row next to the collapse button on desktop, and is the
    // title of the phone menu. A lone section that has the same name would only repeat it: on desktop it is
    // left out, on the phone it stays for screen readers only.
    const loneSection = sections.length === 1 ? sections[0] : undefined;
    const repeatsTitle = loneSection !== undefined && loneSection.label === label;
    const titleInHeader = !isMobile && repeatsTitle;
    const hideHeading = isMobile && repeatsTitle;
    const fill = fillHeight;
    const mainSections = sections.filter((section) => !section.pinBottom);
    const bottomSections = sections.filter((section) => section.pinBottom);
    const body = (
        <div
            className="flex flex-1 flex-col gap-4"
            style={isMobile ? undefined : { width: `calc(${WIDTHS[width].px} - 2rem - 1px)` }}
        >
            {mainSections.map((section) => (
                <section key={section.id} data-section={section.id} className="flex flex-col gap-2">
                    {!titleInHeader && (
                        <div className={cn('flex items-center justify-between gap-2', hideHeading && 'sr-only')}>
                            <h2 className="label flex items-center gap-1.5">
                                <span aria-hidden="true" className="[&_svg]:size-3.5">
                                    {section.icon}
                                </span>
                                {section.label}
                            </h2>
                            {section.headerAction}
                        </div>
                    )}
                    {section.content}
                </section>
            ))}
            {bottomSections.map((section) => (
                <section
                    key={section.id}
                    data-section={section.id}
                    className="mt-auto flex flex-col gap-3 border-t border-border pb-3 pt-3"
                >
                    <h2
                        className={cn(
                            'label flex items-center gap-1.5 border-b border-border pb-2',
                            isMobile ? 'text-[17px]' : 'text-[15px]',
                        )}
                    >
                        <span aria-hidden="true" className="shrink-0 text-(--accent)">
                            {section.icon}
                        </span>
                        {section.label}
                    </h2>
                    {section.content}
                </section>
            ))}
        </div>
    );

    return (
        <SidebarContext.Provider value={context}>
            <div
                className="flex items-start"
                style={{ '--sidebar-footer-h': `${footerHeight}px` } as CSSProperties}
            >
                {!isMobile && hasPanel && (
                    <aside
                        id={panelId}
                        ref={panelRef}
                        aria-label={label}
                        data-collapsed={collapsed || undefined}
                        style={collapsed || WIDTHS[width].cls ? undefined : { width: WIDTHS[width].px }}
                        className={cn(
                            'sticky top-(--app-header-h) flex h-[calc(100dvh-var(--app-header-h)-var(--sidebar-footer-h,0px))] shrink-0 flex-col gap-3 overflow-y-auto overflow-x-hidden border-r border-border bg-card p-3 transition-[width] duration-150',
                            collapsed ? 'w-14' : WIDTHS[width].cls,
                        )}
                    >
                        <div className="flex items-center gap-2 border-b border-border pb-2">
                            <button
                                type="button"
                                className="icon-btn"
                                aria-label={t(collapsed ? 'common:sidebar.expand' : 'common:sidebar.collapse')}
                                title={t(collapsed ? 'common:sidebar.expand' : 'common:sidebar.collapse')}
                                aria-expanded={!collapsed}
                                onClick={() => setCollapsed(!collapsed)}
                            >
                                {collapsed ? <CaretRightIcon size={16} /> : <CaretLeftIcon size={16} />}
                            </button>
                            {!collapsed && (
                                <h2 className="label flex min-w-0 items-center gap-1.5 text-[15px]">
                                    {labelIcon && (
                                        <span aria-hidden="true" className="shrink-0 text-(--accent)">
                                            {labelIcon}
                                        </span>
                                    )}
                                    <span className="truncate">{label}</span>
                                </h2>
                            )}
                        </div>
                        {collapsed ? (
                            <div className="flex flex-col items-center gap-1">
                                {sections.map((section) => {
                                    const count = section.count ?? 0;
                                    return (
                                        <button
                                            key={section.id}
                                            type="button"
                                            className="icon-btn relative"
                                            aria-label={section.label}
                                            title={section.label}
                                            data-filled={section.filled || count > 0 || undefined}
                                            onClick={() => {
                                                pendingFocus.current = {
                                                    sectionId: section.id,
                                                    selector: section.focusSelector,
                                                };
                                                setCollapsed(false);
                                            }}
                                        >
                                            {section.filled && section.filledIcon ? section.filledIcon : section.icon}
                                            {count > 0 && (
                                                <span
                                                    data-testid={`${section.id}-count`}
                                                    className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-(--accent) px-1 text-[10px] font-semibold leading-4 text-(--accent-ink)"
                                                >
                                                    {count}
                                                </span>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        ) : (
                            body
                        )}
                    </aside>
                )}

                <div className={cn('min-w-0 flex-1', fill && 'h-[calc(100dvh-var(--app-header-h)-var(--bottom-nav-h))]')}>
                    <div
                        className={cn(
                            'px-6 pt-3 pb-8 transition-[margin-left] duration-150 max-[920px]:px-3 max-[920px]:pt-2',
                            fill && 'flex h-full flex-col pb-3',
                        )}
                        style={column}
                    >
                        {header ? (
                            <div className={cn('flex flex-col gap-4', fill && 'min-h-0 flex-1')}>
                                {header}
                                {children}
                            </div>
                        ) : (
                            children
                        )}
                    </div>
                </div>
            </div>

            {isMobile && hasPanel && (
                <Sheet open={open} onOpenChange={setOpen}>
                    <SheetContent
                        side="left"
                        showCloseButton={false}
                        id={panelId}
                        className="w-72 max-w-[85vw] overflow-y-auto p-4 sm:max-w-none"
                    >
                        <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                            <SheetTitle className="flex items-center gap-1.5 text-[17px]">
                                {labelIcon && (
                                    <span aria-hidden="true" className="shrink-0 text-(--accent)">
                                        {labelIcon}
                                    </span>
                                )}
                                {label}
                            </SheetTitle>
                            <button
                                type="button"
                                className="icon-btn"
                                aria-label={t('common:sidebar.close')}
                                onClick={() => setOpen(false)}
                            >
                                <XIcon size={16} />
                            </button>
                        </div>
                        <SheetDescription className="sr-only">{label}</SheetDescription>
                        {drawerTop}
                        {body}
                        {drawerBottom && <div className="mt-auto border-t border-border pt-3">{drawerBottom}</div>}
                    </SheetContent>
                </Sheet>
            )}

            {hasFooter && (
                <>
                    <div aria-hidden="true" style={{ height: footerHeight }} />
                    <div
                        ref={footerRef}
                        className="fixed inset-x-0 bottom-(--bottom-nav-h) z-30 border-t border-border bg-[color-mix(in_srgb,var(--bg)_88%,transparent)] backdrop-blur-md"
                    >
                        {footerAligned ? (
                            <div className="flex">
                                {/* Same width as the panel (it animates when collapsed), so the column below lines up with the page. */}
                                {!isMobile && hasPanel && (
                                    <div
                                        aria-hidden="true"
                                        style={collapsed || WIDTHS[width].cls ? undefined : { width: WIDTHS[width].px }}
                                        className={cn(
                                            'shrink-0 transition-[width] duration-150',
                                            collapsed ? 'w-14' : WIDTHS[width].cls,
                                        )}
                                    />
                                )}
                                <div className="min-w-0 flex-1">
                                    <div className="px-6 transition-[margin-left] duration-150" style={column}>
                                        {footer}
                                    </div>
                                </div>
                            </div>
                        ) : (
                            footer
                        )}
                    </div>
                </>
            )}
        </SidebarContext.Provider>
    );
}
