import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import JsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import CssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import HtmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';
import TsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';

self.MonacoEnvironment = { getWorker(_id, label) {
  if (label === 'json') return new JsonWorker();
  if (['css', 'scss', 'less'].includes(label)) return new CssWorker();
  if (['html', 'handlebars', 'razor'].includes(label)) return new HtmlWorker();
  if (['typescript', 'javascript'].includes(label)) return new TsWorker();
  return new EditorWorker();
} };
loader.config({ monaco });
monaco.editor.defineTheme('incident-lab', {
  base: 'vs-dark', inherit: true, rules: [], colors: {
    'editor.background': '#131217', 'editor.foreground': '#e5e5e7', 'editorLineNumber.foreground': '#8a8c92',
    'editor.lineHighlightBackground': '#1b1a1f', 'editor.selectionBackground': '#34343b',
    'editorCursor.foreground': '#ffffff', 'editorWidget.background': '#212023',
  },
});
export default function CodeEditor({ path, content, change, readOnly }: { path: string; content: string; change: (content: string) => void; readOnly: boolean }) {
  return <Editor path={path} value={content} theme="incident-lab" wrapperProps={{ 'data-ui': true }} onChange={value => change(value ?? '')} loading={<div className="empty-state">Loading local editor…</div>} options={{
    readOnly, automaticLayout: true, minimap: { enabled: false }, fontSize: 13, lineHeight: 22,
    padding: { top: 14 }, scrollBeyondLastLine: false, renderLineHighlight: 'line',
    wordWrap: 'off', tabSize: 2, fixedOverflowWidgets: true, ariaLabel: `Source editor: ${path}`,
  }} />;
}
