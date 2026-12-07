import { App } from 'antd';
import { useEffect } from 'react';
import { useBlocker } from 'react-router';

export const DISCARD_TITLE = 'Bỏ tỷ số đang nhập?';
export const DISCARD_CONTENT = 'Tỷ số vừa nhập chưa được lưu và sẽ mất. Bấm "Lưu nháp" trước nếu muốn giữ lại.';
/** The tie drawer's rubber panel saves with "Lưu". */
export const TIE_DISCARD_CONTENT = 'Tỷ số vừa nhập chưa được lưu và sẽ mất. Bấm "Lưu" trước nếu muốn giữ lại.';
/** The tie drawer's order editors save with "Lưu thứ tự thi đấu". */
export const TIE_LINEUP_DISCARD_CONTENT = 'Thứ tự thi đấu vừa chọn chưa được lưu và sẽ mất. Bấm "Lưu thứ tự thi đấu" trước nếu muốn giữ lại.';
/** Both editable parts of the tie drawer can hold an unsaved change. */
export const TIE_BOTH_DISCARD_CONTENT = 'Thứ tự thi đấu hoặc tỷ số chưa được lưu và sẽ mất. Hãy lưu phần muốn giữ trước khi rời đi.';

/**
 * Android Back (or a link to another page) while a typed score is unsaved asks before leaving; closing the tab asks too.
 * The drawer's own moves (close, previous / next match) replace the URL on the same page and have their own prompt, so they pass.
 * `isDirty` is read when it matters (navigation, prompt, unload), so the drawer can keep its dirty flag in a ref.
 * `content` is read the same way: the drawer knows whether it shows a tie only once its detail has loaded.
 */
export interface BackGuardTexts {
  title?: string;
  okText?: string;
  cancelText?: string;
  /** The leave button is red only when leaving throws something away. */
  danger?: boolean;
}

export function useDrawerBackGuard(isDirty: () => boolean, onLeave: () => void, content: () => string = () => DISCARD_CONTENT, texts: BackGuardTexts = {}): void {
  const { modal } = App.useApp();
  const blocker = useBlocker(({ currentLocation, nextLocation, historyAction }) => isDirty() && (historyAction === 'POP' || currentLocation.pathname !== nextLocation.pathname));

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    // The draft was saved or dropped while the navigation waited: nothing to ask.
    if (!isDirty()) return blocker.proceed();
    const dialog = modal.confirm({
      title: texts.title ?? DISCARD_TITLE,
      content: content(),
      okText: texts.okText ?? 'Bỏ và rời đi',
      okButtonProps: { danger: texts.danger ?? true },
      cancelText: texts.cancelText ?? 'Hủy',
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
