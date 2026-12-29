import React, { useEffect, useRef, useState } from 'react';
import { FaBold, FaItalic, FaUnderline } from 'react-icons/fa';
import { useTranslation } from '../../i18n/hooks/useTranslation';

/**
 * Toolbar flotante al seleccionar texto (sin BubbleMenu oficial de TipTap).
 */
const NoteBubbleMenu = ({ editor }) => {
  const { t } = useTranslation('notes');
  const [pos, setPos] = useState(null);
  const rangeRef = useRef({ from: 0, to: 0 });

  useEffect(() => {
    if (!editor || editor.isDestroyed) return undefined;

    const update = () => {
      try {
        if (editor.isDestroyed || !editor.view) {
          setPos(null);
          return;
        }
        const { state, view } = editor;
        const { empty, from, to } = state.selection;
        if (empty || from === to) {
          setPos(null);
          return;
        }
        rangeRef.current = { from, to };
        const start = view.coordsAtPos(from);
        const end = view.coordsAtPos(to);
        setPos({
          left: (start.left + end.left) / 2,
          top: Math.min(start.top, end.top) - 8
        });
      } catch {
        setPos(null);
      }
    };

    const clear = () => setPos(null);

    editor.on('selectionUpdate', update);
    editor.on('transaction', update);
    editor.on('blur', clear);
    editor.on('focus', update);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);

    return () => {
      editor.off('selectionUpdate', update);
      editor.off('transaction', update);
      editor.off('blur', clear);
      editor.off('focus', update);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [editor]);

  if (!editor || editor.isDestroyed || !pos) return null;

  const apply = (commandName) => {
    const { from, to } = rangeRef.current;
    try {
      editor.view.focus();
      let chain = editor.chain().focus();
      if (from !== to) {
        chain = chain.setTextSelection({ from, to });
      }
      const toggleMark = (markName) => {
        const markType = editor.state.schema.marks[markName];
        if (!markType) return;
        const { from: a, to: b, empty } = editor.state.selection;
        let tr = editor.state.tr;
        if (empty) {
          const stored = editor.state.storedMarks || editor.state.selection.$from.marks();
          if (markType.isInSet(stored)) tr = tr.removeStoredMark(markType);
          else tr = tr.addStoredMark(markType.create());
        } else if (editor.isActive(markName)) {
          tr = tr.removeMark(a, b, markType);
        } else {
          tr = tr.addMark(a, b, markType.create());
        }
        editor.view.dispatch(tr.scrollIntoView());
      };

      if (commandName === 'bold') toggleMark('bold');
      else if (commandName === 'italic') toggleMark('italic');
      else if (commandName === 'underline') toggleMark('underline');
      else if (commandName === 'highlight') chain.toggleHighlight().run();
      else if (typeof commandName === 'function') commandName(editor);
      rangeRef.current = {
        from: editor.state.selection.from,
        to: editor.state.selection.to
      };
    } catch (err) {
      console.error('[NoteBubbleMenu] apply:', err);
    }
  };

  return (
    <div
      className="note-bubble-menu"
      style={{
        position: 'fixed',
        left: pos.left,
        top: pos.top,
        transform: 'translate(-50%, -100%)',
        zIndex: 10050
      }}
    >
      <button
        type="button"
        className={editor.isActive('bold') ? 'active' : ''}
        onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); apply('bold'); }}
        title={t('editor.boldShort')}
      >
        <FaBold size={11} />
      </button>
      <button
        type="button"
        className={editor.isActive('italic') ? 'active' : ''}
        onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); apply('italic'); }}
        title={t('editor.italicShort')}
      >
        <FaItalic size={11} />
      </button>
      <button
        type="button"
        className={editor.isActive('underline') ? 'active' : ''}
        onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); apply('underline'); }}
        title={t('editor.underlineShort')}
      >
        <FaUnderline size={11} />
      </button>
      <button
        type="button"
        className={editor.isActive('highlight') ? 'active' : ''}
        onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); apply('highlight'); }}
        title={t('editor.highlightShort')}
      >
        <i className="pi pi-sun" style={{ fontSize: '0.75rem' }} />
      </button>
      <button
        type="button"
        className={editor.isActive('link') ? 'active' : ''}
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          apply((ed) => {
            const prev = ed.getAttributes('link').href;
            const url = window.prompt(t('editor.linkPrompt'), prev || 'https://');
            if (url === null) return;
            if (url === '') {
              ed.chain().focus().extendMarkRange('link').unsetLink().run();
              return;
            }
            ed.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
          });
        }}
        title={t('editor.linkShort')}
      >
        <i className="pi pi-link" style={{ fontSize: '0.75rem' }} />
      </button>
    </div>
  );
};

export default NoteBubbleMenu;
