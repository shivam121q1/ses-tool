import { useEffect, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyle } from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import Image from '@tiptap/extension-image';
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Heading1,
  Heading2,
  List,
  ListOrdered,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Link as LinkIcon,
  Image as ImageIcon,
  Quote,
  Code,
  Undo,
  Redo,
  Braces,
  MousePointerClick,
} from 'lucide-react';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  detectedVars: string[];
}

export function RichTextEditor({ value, onChange, detectedVars }: RichTextEditorProps) {
  const [showVarMenu, setShowVarMenu] = useState(false);
  const [customVar, setCustomVar] = useState('');

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        link: {
          openOnClick: false,
          HTMLAttributes: {
            style: 'color:#2563eb;text-decoration:underline;',
          },
        },
      }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      TextStyle,
      Color,
      Image.configure({
        HTMLAttributes: {
          style: 'max-width:100%;height:auto;border-radius:8px;',
        },
      }),
    ],
    content: value,
    onUpdate: ({ editor: ed }) => {
      onChange(ed.getHTML());
    },
  });

  // Sync external changes (e.g., loading a template or switching from HTML editor)
  useEffect(() => {
    if (!editor) return;
    const current = editor.getHTML();
    if (value !== current) {
      editor.commands.setContent(value || '', { emitUpdate: false });
    }
  }, [value, editor]);

  if (!editor) {
    return <div className="p-6 text-sm text-slate-400">Initializing Visual Editor...</div>;
  }

  const addLink = () => {
    const prev = editor.getAttributes('link').href || 'https://';
    const url = window.prompt('Enter link URL (or {{variable}}):', prev);
    if (url === null) return;
    if (url.trim() === '') {
      editor.chain().focus().unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
  };

  const addImage = () => {
    const url = window.prompt('Enter image URL (https://...):');
    if (!url?.trim()) return;
    editor.chain().focus().setImage({ src: url.trim() }).run();
  };

  const insertCtaLink = () => {
    const label = window.prompt('Button label:', 'Get Started');
    if (!label) return;
    const url = window.prompt('Button URL (supports {{actionUrl}}):', '{{actionUrl}}');
    if (!url) return;
    editor
      .chain()
      .focus()
      .insertContent(
        `<p><a href="${url}" style="display:inline-block;padding:12px 24px;background-color:#2563eb;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;">${label}</a></p>`
      )
      .run();
  };

  const insertVariable = (varName: string) => {
    const clean = varName.trim().replace(/[{}]/g, '');
    if (!clean) return;
    editor.chain().focus().insertContent(`{{${clean}}}`).run();
    setShowVarMenu(false);
    setCustomVar('');
  };

  const ToolBtn = ({
    active,
    onClick,
    title,
    children,
  }: {
    active?: boolean;
    onClick: () => void;
    title: string;
    children: React.ReactNode;
  }) => (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`p-1.5 rounded-md transition-colors ${
        active
          ? 'bg-slate-900 text-white'
          : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
      }`}
    >
      {children}
    </button>
  );

  return (
    <div className="flex flex-col border border-slate-200 rounded-xl bg-white overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 px-2.5 py-2 bg-slate-50 border-b border-slate-200">
        <ToolBtn onClick={() => editor.chain().focus().undo().run()} title="Undo">
          <Undo className="w-4 h-4" />
        </ToolBtn>
        <ToolBtn onClick={() => editor.chain().focus().redo().run()} title="Redo">
          <Redo className="w-4 h-4" />
        </ToolBtn>

        <div className="w-px h-5 bg-slate-200 mx-1" />

        <ToolBtn
          active={editor.isActive('heading', { level: 1 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          title="Heading 1"
        >
          <Heading1 className="w-4 h-4" />
        </ToolBtn>
        <ToolBtn
          active={editor.isActive('heading', { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          title="Heading 2"
        >
          <Heading2 className="w-4 h-4" />
        </ToolBtn>

        <div className="w-px h-5 bg-slate-200 mx-1" />

        <ToolBtn
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
          title="Bold"
        >
          <Bold className="w-4 h-4" />
        </ToolBtn>
        <ToolBtn
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          title="Italic"
        >
          <Italic className="w-4 h-4" />
        </ToolBtn>
        <ToolBtn
          active={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          title="Underline"
        >
          <UnderlineIcon className="w-4 h-4" />
        </ToolBtn>
        <ToolBtn
          active={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
          title="Strikethrough"
        >
          <Strikethrough className="w-4 h-4" />
        </ToolBtn>

        <label
          title="Text color"
          className="flex items-center px-1.5 py-1 rounded-md hover:bg-slate-200/70 cursor-pointer"
        >
          <input
            type="color"
            className="w-4 h-4 border-0 bg-transparent cursor-pointer p-0"
            onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
            value={editor.getAttributes('textStyle').color || '#1e293b'}
          />
        </label>

        <div className="w-px h-5 bg-slate-200 mx-1" />

        <ToolBtn
          active={editor.isActive({ textAlign: 'left' })}
          onClick={() => editor.chain().focus().setTextAlign('left').run()}
          title="Align Left"
        >
          <AlignLeft className="w-4 h-4" />
        </ToolBtn>
        <ToolBtn
          active={editor.isActive({ textAlign: 'center' })}
          onClick={() => editor.chain().focus().setTextAlign('center').run()}
          title="Align Center"
        >
          <AlignCenter className="w-4 h-4" />
        </ToolBtn>
        <ToolBtn
          active={editor.isActive({ textAlign: 'right' })}
          onClick={() => editor.chain().focus().setTextAlign('right').run()}
          title="Align Right"
        >
          <AlignRight className="w-4 h-4" />
        </ToolBtn>

        <div className="w-px h-5 bg-slate-200 mx-1" />

        <ToolBtn
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          title="Bullet List"
        >
          <List className="w-4 h-4" />
        </ToolBtn>
        <ToolBtn
          active={editor.isActive('orderedList')}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          title="Numbered List"
        >
          <ListOrdered className="w-4 h-4" />
        </ToolBtn>
        <ToolBtn
          active={editor.isActive('blockquote')}
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          title="Blockquote"
        >
          <Quote className="w-4 h-4" />
        </ToolBtn>
        <ToolBtn
          active={editor.isActive('codeBlock')}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
          title="Code Block"
        >
          <Code className="w-4 h-4" />
        </ToolBtn>

        <div className="w-px h-5 bg-slate-200 mx-1" />

        <ToolBtn active={editor.isActive('link')} onClick={addLink} title="Insert Link">
          <LinkIcon className="w-4 h-4" />
        </ToolBtn>
        <ToolBtn onClick={addImage} title="Insert Image URL">
          <ImageIcon className="w-4 h-4" />
        </ToolBtn>
        <ToolBtn onClick={insertCtaLink} title="Insert CTA Button">
          <MousePointerClick className="w-4 h-4" />
        </ToolBtn>

        {/* Insert Dynamic Variable Dropdown */}
        <div className="relative ml-auto">
          <button
            type="button"
            onClick={() => setShowVarMenu((s) => !s)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
          >
            <Braces className="w-3.5 h-3.5" />
            Insert {'{{var}}'}
          </button>

          {showVarMenu && (
            <div className="absolute right-0 mt-1.5 w-60 bg-white rounded-lg shadow-lg border border-slate-200 p-2.5 z-20">
              <div className="flex gap-1.5 mb-2">
                <input
                  type="text"
                  value={customVar}
                  onChange={(e) => setCustomVar(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      insertVariable(customVar);
                    }
                  }}
                  placeholder="variableName"
                  className="flex-1 min-w-0 px-2 py-1 text-xs border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                <button
                  type="button"
                  onClick={() => insertVariable(customVar)}
                  className="px-2 py-1 text-xs font-medium bg-slate-900 text-white rounded hover:bg-slate-800"
                >
                  Add
                </button>
              </div>
              <div className="text-[11px] font-medium text-slate-400 uppercase mb-1">
                Quick Tokens
              </div>
              <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto">
                {Array.from(new Set([...detectedVars, 'firstName', 'companyName', 'actionUrl', 'otpCode'])).map(
                  (v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => insertVariable(v)}
                      className="px-2 py-0.5 text-xs bg-slate-100 hover:bg-amber-100 text-slate-700 rounded font-mono"
                    >
                      {`{{${v}}}`}
                    </button>
                  )
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Editor Surface */}
      <div className="max-h-[480px] overflow-y-auto bg-white">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
