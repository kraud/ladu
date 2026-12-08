import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { mockMobileViewport } from '@/test/viewport';
import { useUiStore } from '@/stores/uiStore';
import { SidebarLayout, type SidebarSection } from '@/components/layout/sidebar/SidebarLayout';
import { StickyFooter } from './StickyFooter';

const SECTION: SidebarSection = { id: 'one', label: 'First', icon: <i />, content: <div>Panel content</div> };
const bar = () => screen.getByTestId('sticky-footer');

describe('StickyFooter next to a docked panel', () => {
    it('starts after the panel, so that it does not cover it', () => {
        renderWithProviders(
            <SidebarLayout id="intakeText" width="wide" label="Your text" sections={[SECTION]}>
                <StickyFooter>Next</StickyFooter>
            </SidebarLayout>,
        );
        expect(bar().style.left).toBe('24rem');
    });

    it('starts after the rail when the panel is collapsed', () => {
        useUiStore.getState().setSidebarCollapsed('intakeText', true);
        renderWithProviders(
            <SidebarLayout id="intakeText" width="wide" label="Your text" sections={[SECTION]}>
                <StickyFooter>Next</StickyFooter>
            </SidebarLayout>,
        );
        expect(bar().style.left).toBe('3.5rem');
        useUiStore.getState().setSidebarCollapsed('intakeText', false);
    });

    it('is the full-width bar with no panel, on a phone, and outside a layout', () => {
        const { unmount } = renderWithProviders(
            <SidebarLayout id="intakeText" label="Your text" sections={[]}>
                <StickyFooter>Next</StickyFooter>
            </SidebarLayout>,
        );
        expect(bar().style.left).toBe('');
        unmount();

        renderWithProviders(<StickyFooter>Next</StickyFooter>);
        expect(bar().style.left).toBe('');
    });

    it('does not move on a phone: the panel is a menu there', () => {
        mockMobileViewport();
        renderWithProviders(
            <SidebarLayout id="intakeText" label="Your text" sections={[SECTION]}>
                <StickyFooter>Next</StickyFooter>
            </SidebarLayout>,
        );
        expect(bar().style.left).toBe('');
    });
});
