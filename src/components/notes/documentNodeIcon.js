import React from 'react';
import { iconThemes } from '../../themes/icon-themes';
import { FolderIconRenderer, FolderIconPresets } from '../FolderIconSelector';
import { isNotebook, isQuickNotesGroup, isLibraryFile, isLinkedFolder, isCloudFolder, libraryFileKind } from './notesBrowse';
import { sizeTreeIcon, treeGlyphStyle } from '../sidebar/sizeTreeIcon';

/** Icono y color por categoría de visor, para los archivos de la biblioteca. */
const FILE_KIND_ICON = {
  pdf: { icon: 'pi pi-file-pdf', color: '#ef5350' },
  image: { icon: 'pi pi-image', color: '#66bb6a' },
  markdown: { icon: 'pi pi-file-edit', color: '#64b5f6' },
  text: { icon: 'pi pi-align-left', color: '#90a4ae' },
  video: { icon: 'pi pi-video', color: '#ab47bc' },
  audio: { icon: 'pi pi-volume-up', color: '#ffa726' },
  unsupported: { icon: 'pi pi-box', color: '#8d9aa5' }
};

export function renderDocumentNodeIcon(node, { iconTheme = 'nord', size = 20, expanded = false, NotebookIcon } = {}) {
  if (!node) return null;
  const glyph = treeGlyphStyle(size);

  if (isQuickNotesGroup(node)) {
    return <i className="pi pi-bolt" style={{ ...glyph, color: '#ffc107' }} />;
  }

  if (isCloudFolder(node)) {
    return (
      <i
        className="pi pi-cloud"
        style={{ ...glyph, color: '#4fc3f7' }}
        title={node.data?.remotePath || 'Nextcloud'}
      />
    );
  }

  if (isLinkedFolder(node)) {
    return (
      <i
        className={expanded ? 'pi pi-folder-open' : 'pi pi-folder'}
        style={{ ...glyph, color: '#26c6da' }}
        title={node.data?.absPath}
      />
    );
  }

  if (isLibraryFile(node)) {
    const { icon, color } = FILE_KIND_ICON[libraryFileKind(node)] || FILE_KIND_ICON.unsupported;
    return <i className={icon} style={{ ...glyph, color }} />;
  }

  if (isNotebook(node)) {
    if (node.data?.customIcon) {
      const preset = Object.values(FolderIconPresets).find((p) => p.id === node.data.customIcon);
      if (preset) {
        return <FolderIconRenderer preset={preset} pixelSize={size} />;
      }
    }
    if (NotebookIcon) {
      return <NotebookIcon themeKey={iconTheme} isOpen={expanded} size={size} />;
    }
    return <i className="pi pi-book" style={{ ...glyph, color: '#64b5f6' }} />;
  }

  if (node.data?.icon) {
    return (
      <span style={{
        ...glyph,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center'
      }}
      >
        {node.data.icon}
      </span>
    );
  }

  const themeKey = String(iconTheme || 'nord').toLowerCase();
  const themeIcons = iconThemes[themeKey]?.icons || iconThemes[iconTheme]?.icons || iconThemes.nord?.icons || {};
  if (themeIcons.file && React.isValidElement(themeIcons.file)) {
    return sizeTreeIcon(themeIcons.file, size);
  }

  return <i className="pi pi-file" style={{ ...glyph, color: '#64b5f6' }} />;
}
