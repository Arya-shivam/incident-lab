import type { ReactNode } from 'react';
import { FileCode2, Folder } from 'lucide-react';
import type { FileEntry } from '@incident-lab/shared';
interface TreeNode { name: string; path: string; file: boolean; children: Map<string, TreeNode>; }
export default function FileTree({ files, selected, select }: { files: FileEntry[]; selected: string | null; select: (path: string) => void }) {
  const root: TreeNode = { name: '', path: '', file: false, children: new Map() };
  for (const file of files) {
    const parts = file.path.split('/'); let node = root;
    parts.forEach((name, index) => {
      const path = parts.slice(0, index + 1).join('/');
      if (!node.children.has(name)) node.children.set(name, { name, path, file: index === parts.length - 1, children: new Map() });
      node = node.children.get(name)!;
    });
  }
  const render = (node: TreeNode): ReactNode[] => [...node.children.values()].sort((a, b) => Number(a.file) - Number(b.file) || a.name.localeCompare(b.name)).map(child => child.file ? <button key={child.path} className={`file-tree-file ${selected === child.path ? 'selected' : ''}`} onClick={() => select(child.path)} title={child.path}><FileCode2 size={14} /><span>{child.name}</span></button> : <details key={child.path} open className="file-tree-folder"><summary><Folder size={14} />{child.name}</summary><div>{render(child)}</div></details>);
  return <nav className="file-tree" aria-label="Workspace files">{render(root)}</nav>;
}
