import React, { useEffect } from 'react';
import { iconThemes, ensureIconTheme } from '../../themes/icon-themes';
import { useTreeThemeCss } from '../../hooks/useTreeThemeCss';
import { applySurfaceTint } from './tintIconSvg';
import { useIconColorTick } from '../../hooks/useIconColorTick';
import { useTranslation } from '../../i18n/hooks/useTranslation';
import '../../styles/components/tree-themes.css';

const ICON = 14;

function cloneIcon(node, size = ICON) {
  if (!node || !React.isValidElement(node)) return null;
  return React.cloneElement(node, {
    width: size,
    height: size,
    style: {
      ...(node.props?.style || {}),
      width: `${size}px`,
      height: `${size}px`,
      flexShrink: 0
    }
  });
}

const ProtocolFolderIcon = ({ open = false }) => (
  open ? (
    <svg className="protocol-folder-icon" viewBox="0 0 16 16" width="20" height="20" fill="none" aria-hidden="true">
      <path
        d="M2 4.5h4.2l1.1 1.2H14V6.2l-1.2 5.3H3.1L2 6.2V4.5z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M2 6.2h11.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ) : (
    <svg className="protocol-folder-icon" viewBox="0 0 16 16" width="20" height="20" fill="none" aria-hidden="true">
      <path
        d="M2.2 4.2h4l1.2 1.2H13.8v6.4H2.2V4.2z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  )
);

/** Mini árbol vivo para el tab Estilo del menú de apariencia. */
const SidebarTreeLivePreview = ({
  treeTheme = 'cursorCompact',
  iconTheme = 'nord',
  fontColor
}) => {
  useEffect(() => {
    ensureIconTheme(iconTheme);
  }, [iconTheme]);
  const { t } = useTranslation('settings');
  const treeCssReady = useTreeThemeCss(treeTheme);
  const iconColorTick = useIconColorTick();
  void iconColorTick;

  const icons = iconThemes[iconTheme]?.icons;
  const folder = cloneIcon(applySurfaceTint(icons?.folder, 'sidebar', iconTheme)) || <i className="pi pi-folder" style={{ fontSize: '0.75rem' }} />;
  const ssh = cloneIcon(applySurfaceTint(icons?.ssh, 'sidebar', iconTheme)) || <i className="pi pi-server" style={{ fontSize: '0.75rem' }} />;

  if (!treeCssReady) return null;

  if (treeTheme === 'protocol') {
    return (
      <div
        className="sap-live-preview tree-preview-container tree-theme-protocol"
        style={fontColor ? { color: fontColor } : undefined}
      >
        <div className="tree-preview-node sap-live-node">
          <ProtocolFolderIcon open />
          <span className="protocol-preview-name">Production</span>
          <span className="protocol-folder-count">(2)</span>
        </div>
        <div className="tree-preview-children">
          <div className="tree-preview-child">
            <div className="tree-preview-node sap-live-node">
              <span className="protocol-badge protocol-badge--ssh">ssh</span>
              <span>prod-web-01</span>
              <span className="protocol-meta">· SSH · 10.0.1.12</span>
            </div>
          </div>
          <div className="tree-preview-child">
            <div className="tree-preview-node sap-live-node">
              <span className="protocol-badge protocol-badge--rdp">rdp</span>
              <span>prod-win-db</span>
              <span className="protocol-meta">· RDP · 10.0.2.20</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`sap-live-preview tree-preview-container tree-theme-${treeTheme}`}
      style={fontColor ? { color: fontColor } : undefined}
    >
      <div className="tree-preview-node sap-live-node">
        {folder}
        <span>{t('appearance.sessionExplorer.previewProduction')}</span>
      </div>
      <div className="tree-preview-children">
        <div className="tree-preview-child">
          <div className="tree-preview-node sap-live-node">
            {folder}
            <span>{t('appearance.sessionExplorer.previewWebShort')}</span>
          </div>
          <div className="tree-preview-children">
            <div className="tree-preview-child">
              <div className="tree-preview-node sap-live-node">
                {ssh}
                <span>app-01</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SidebarTreeLivePreview;
