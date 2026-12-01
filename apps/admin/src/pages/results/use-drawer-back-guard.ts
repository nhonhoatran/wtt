import { App } from 'antd';
import { useEffect } from 'react';
import { useBlocker } from 'react-router';

export const DISCARD_TITLE = 'Bỏ tỷ số đang nhập?';
export const DISCARD_CONTENT = 'Tỷ số vừa nhập chưa được lưu và sẽ mất. Bấm "Lưu nháp" trước nếu muốn giữ lại.';

/**
 * Android Back (or a link to another page) while a typed score is unsaved asks before leaving; closing the tab asks too.
 * The drawer's own moves (close, previous / next match) replace the URL on the same page and have their own prompt, so they pass.
 * `isDirty` is read when it matters (navigation, prompt, unload), so the drawer can keep its dirty flag in a ref.
 */
export function useDrawerBackGuard(isDirty: () => boolean, onLeave: () => void): void {
  const { modal } = App.useApp();
  const blocker = useBlocker(({ currentLocation, nextLocation, historyAction }) => isDirty() && (historyAction === 'POP' || currentLocation.pathname !== nextLocation.pathname));

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    // The draft was saved or dropped while the navigation waited: nothing to ask.
    if (!isDirty()) return blocker.proceed();
    const dialog = modal.confirm({
      title: DISCARD_TITLE,
      content: DISCARD_CONTENT,
      okText: 'Bỏ và rời đi',
      okButtonProps: { danger: true },
      cancelText: 'Hủy',
      onOk: () => {
        onLeave();
        blocker.proceed();
      },
      onCancel: () => blocker.reset(),
    });
    return () => dialog.destroy();
  }, [blocker.state]);

  useEffect(() => {
    const warnUnload = (event: BeforeUnloadEvent) => {
      if (!isDirty()) return;
      event.preventDefault();
      event.returnValue = DISCARD_TITLE;
    };
    window.addEventListener('beforeunload', warnUnload);
    return () => window.removeEventListener('beforeunload', warnUnload);
  }, []);
}
