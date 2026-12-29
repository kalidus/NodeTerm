import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { Password } from 'primereact/password';
import { Checkbox } from 'primereact/checkbox';
import { InputText } from 'primereact/inputtext';
import AppDialog from './ui/AppDialog';
import { SidePanel, NavSection, NavItem } from './ui/SidePanel';
import { SettingsPage, SettingsSection } from './ui/SettingsPage';
import Button from './ui/Button';
import Badge from './ui/Badge';
import Icon from './ui/Icon';
import '../styles/components/ui/theme-pickers.css';
import { useTranslation } from '../i18n/hooks/useTranslation';

const CONNECTION_TYPE_LABELS = {
  ssh: { label: 'SSH', icon: 'Server' },
  rdp: { label: 'RDP', icon: 'Monitor' },
  'rdp-guacamole': { label: 'RDP', icon: 'Monitor' },
  vnc: { label: 'VNC', icon: 'Eye' },
  'vnc-guacamole': { label: 'VNC', icon: 'Eye' },
  sftp: { label: 'SFTP', icon: 'FolderOpen' },
  ftp: { label: 'FTP', icon: 'FolderOpen' },
  scp: { label: 'SCP', icon: 'FolderOpen' },
  'ssh-tunnel': { labelKey: 'users.tunnel', icon: 'ArrowLeftRight' }
};

const WALLIX_PATTERN = /^(.+)@(.+)@(.+):(.+):(.+)$/;
const SSH_LIKE_TYPES = new Set([
  'ssh', 'rdp', 'rdp-guacamole', 'vnc', 'vnc-guacamole', 'sftp', 'ftp', 'scp', 'ssh-tunnel'
]);

function getTypeInfo(type, t) {
  const info = CONNECTION_TYPE_LABELS[type] || { label: (type || 'SSH').toUpperCase(), icon: 'Server' };
  if (info.labelKey && t) return { ...info, label: t(info.labelKey) };
  return info;
}

export function extractBastionTargetUser(bastionUserStr) {
  if (!bastionUserStr) return null;
  const match = bastionUserStr.match(WALLIX_PATTERN);
  if (match) return match[5];
  const lastColon = bastionUserStr.lastIndexOf(':');
  if (lastColon !== -1 && lastColon < bastionUserStr.length - 1) {
    return bastionUserStr.substring(lastColon + 1);
  }
  return bastionUserStr;
}

function isWallixString(str) {
  return str ? WALLIX_PATTERN.test(str) : false;
}

function extractUsersFromNodes(nodes, result = new Map()) {
  if (!Array.isArray(nodes)) return result;
  for (const node of nodes) {
    const type = node.type || node.data?.type;
    if (type && SSH_LIKE_TYPES.has(type)) {
      let username;
      if (node.data?.useBastionWallix && node.data?.bastionUser) {
        username = extractBastionTargetUser(node.data.bastionUser);
      } else {
        const rawUser = node.data?.user || node.data?.username;
        username = rawUser && isWallixString(rawUser) ? extractBastionTargetUser(rawUser) : rawUser;
      }
      if (username) {
        if (!result.has(username)) result.set(username, []);
        result.get(username).push(node);
      }
    }
    if (node.children?.length) {
      extractUsersFromNodes(node.children, result);
    }
  }
  return result;
}

const UsersSettingsTab = ({ nodes = [], onUpdateUserPassword, onEditConnection }) => {
  const { t } = useTranslation('settings');
  const [selectedUser, setSelectedUser] = useState(null);
  const [searchText, setSearchText] = useState('');
  const [connSearchText, setConnSearchText] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [changePasswordVisible, setChangePasswordVisible] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [selectedConnectionKeys, setSelectedConnectionKeys] = useState(new Set());
  const [passwordError, setPasswordError] = useState('');
  const [applySuccess, setApplySuccess] = useState(false);

  const connListScrollRef = useRef(null);
  const usersMap = useMemo(() => extractUsersFromNodes(nodes), [nodes]);

  const usersList = useMemo(() => {
    const arr = Array.from(usersMap.entries()).map(([username, connections]) => ({
      username,
      connections,
      count: connections.length,
      types: [...new Set(connections.map(n => n.type || n.data?.type).filter(Boolean))],
      hasBastion: connections.some(n =>
        (n.data?.useBastionWallix && n.data?.bastionUser) ||
        isWallixString(n.data?.user || n.data?.username)
      )
    }));
    if (!searchText.trim()) return arr;
    const lower = searchText.toLowerCase();
    return arr.filter(u => u.username.toLowerCase().includes(lower));
  }, [usersMap, searchText]);

  const handleSelectUser = useCallback((user) => {
    setSelectedUser(user);
    setSelectedConnectionKeys(new Set(user.connections.map(n => n.key)));
    setApplySuccess(false);
    setConnSearchText('');
    setCurrentPage(1);
    if (connListScrollRef.current) connListScrollRef.current.scrollTop = 0;
  }, []);

  useEffect(() => {
    if (connListScrollRef.current) connListScrollRef.current.scrollTop = 0;
  }, [currentPage]);

  const handleOpenChangePassword = useCallback(() => {
    setNewPassword('');
    setConfirmPassword('');
    setPasswordError('');
    setApplySuccess(false);
    setChangePasswordVisible(true);
  }, []);

  const handleApplyPassword = useCallback(() => {
    if (!newPassword) {
      setPasswordError(t('users.empty'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(t('users.mismatch'));
      return;
    }
    setPasswordError('');

    const nodeIds = selectedConnectionKeys.size === selectedUser.connections.length
      ? null
      : Array.from(selectedConnectionKeys);

    onUpdateUserPassword?.(selectedUser.username, newPassword, nodeIds);

    window.toast?.current?.show?.({
      severity: 'success',
      summary: t('users.toastTitle'),
      detail: t('users.toastDetail', { user: selectedUser?.username }),
      life: 3000
    });

    setApplySuccess(true);
    setChangePasswordVisible(false);
    setNewPassword('');
    setConfirmPassword('');
  }, [newPassword, confirmPassword, selectedUser, selectedConnectionKeys, onUpdateUserPassword, t]);

  const toggleConnectionSelection = useCallback((key) => {
    setSelectedConnectionKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const filteredConnections = useMemo(() => {
    if (!selectedUser?.connections) return [];
    if (!connSearchText.trim()) return selectedUser.connections;
    const term = connSearchText.toLowerCase().trim();
    return selectedUser.connections.filter(conn => {
      const label = (conn.label || conn.data?.name || '').toLowerCase();
      const type = (conn.type || conn.data?.type || '').toLowerCase();
      const host = (conn.data?.host || conn.data?.hostname || conn.data?.server || conn.data?.targetServer || conn.data?.bastionHost || '').toLowerCase();
      const bastion = (conn.data?.bastionUser || '').toLowerCase();
      const user = (conn.data?.user || conn.data?.username || '').toLowerCase();
      const port = conn.data?.port ? String(conn.data.port) : '';
      return label.includes(term) || host.includes(term) || type.includes(term) || bastion.includes(term) || user.includes(term) || port.includes(term);
    });
  }, [selectedUser, connSearchText]);

  const totalPages = Math.max(1, Math.ceil(filteredConnections.length / pageSize));
  const activePage = Math.min(currentPage, totalPages);

  const pagedConnections = useMemo(() => {
    const start = (activePage - 1) * pageSize;
    return filteredConnections.slice(start, start + pageSize);
  }, [filteredConnections, activePage, pageSize]);

  const areAllUserConnectionsSelected = Boolean(
    selectedUser &&
    selectedUser.connections.length > 0 &&
    selectedConnectionKeys.size === selectedUser.connections.length
  );

  const areAllFilteredSelected = Boolean(
    filteredConnections.length > 0 &&
    filteredConnections.every(conn => selectedConnectionKeys.has(conn.key))
  );

  const areAllPageSelected = Boolean(
    pagedConnections.length > 0 &&
    pagedConnections.every(conn => selectedConnectionKeys.has(conn.key))
  );

  const toggleAllUserConnections = useCallback(() => {
    if (!selectedUser) return;
    if (areAllUserConnectionsSelected) {
      setSelectedConnectionKeys(new Set());
    } else {
      setSelectedConnectionKeys(new Set(selectedUser.connections.map(n => n.key)));
    }
  }, [selectedUser, areAllUserConnectionsSelected]);

  const toggleFilteredConnections = useCallback(() => {
    if (!selectedUser) return;
    setSelectedConnectionKeys(prev => {
      const next = new Set(prev);
      if (areAllFilteredSelected) filteredConnections.forEach(c => next.delete(c.key));
      else filteredConnections.forEach(c => next.add(c.key));
      return next;
    });
  }, [selectedUser, areAllFilteredSelected, filteredConnections]);

  const togglePageConnections = useCallback(() => {
    setSelectedConnectionKeys(prev => {
      const next = new Set(prev);
      if (areAllPageSelected) pagedConnections.forEach(c => next.delete(c.key));
      else pagedConnections.forEach(c => next.add(c.key));
      return next;
    });
  }, [areAllPageSelected, pagedConnections]);

  return (
    <div className="nt-users-layout">
      <aside className="nt-users-layout__aside">
        <div style={{ flex: 1, minHeight: 0 }}>
          <SidePanel
            ariaLabel={t('users.detected')}
            searchValue={searchText}
            onSearchChange={setSearchText}
            searchPlaceholder={t('users.search')}
            emptyText={searchText ? t('users.noMatches') : t('users.none')}
            isEmpty={usersList.length === 0}
          >
            <NavSection title={t('users.inSessions')}>
              {usersList.map(user => (
                <NavItem
                  key={user.username}
                  icon="User"
                  label={user.username}
                  description={`${user.count} ${user.count === 1 ? t('users.connectionOne') : t('users.connectionMany')}${user.hasBastion ? ' · Bastion' : ''}`}
                  active={selectedUser?.username === user.username}
                  onClick={() => handleSelectUser(user)}
                  trailing={user.types.slice(0, 2).map((type) => getTypeInfo(type, t).label).join(' · ')}
                />
              ))}
            </NavSection>
          </SidePanel>
        </div>
        <div className="nt-users-layout__footer">
          {usersMap.size} {usersMap.size === 1 ? t('users.uniqueOne') : t('users.uniqueMany')}
        </div>
      </aside>

      <div className="nt-users-layout__detail" ref={connListScrollRef}>
        {!selectedUser ? (
          <div className="nt-users-empty">
            <Icon name="Users" size={26} />
            <span>{t('users.pick')}</span>
          </div>
        ) : (
          <SettingsPage
            wide
            title={selectedUser.username}
            description={`${selectedUser.count} ${selectedUser.count === 1 ? t('users.associatedOne') : t('users.associatedMany')} · ${selectedUser.types.map((type) => getTypeInfo(type, t).label).join(', ')}`}
            showSavedIndicator={false}
            headerRight={
              <Button
                variant="primary"
                size="sm"
                icon="KeyRound"
                disabled={selectedConnectionKeys.size === 0}
                onClick={handleOpenChangePassword}
              >
                {t('users.changePassword', { count: selectedConnectionKeys.size })}
              </Button>
            }
          >
            {applySuccess && (
              <SettingsSection padded>
                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)', color: 'var(--nt-color-success)', fontSize: 'var(--nt-text-base)' }}>
                  <Icon name="CircleCheck" size={16} />
                  <span>{t('users.updated')}</span>
                </div>
              </SettingsSection>
            )}

            <SettingsSection title={t('users.connections', { count: filteredConnections.length })}>
              <div className="nt-catalog-toolbar">
                <div className="nt-inline-search">
                  <Icon name="Search" size={14} className="nt-inline-search__icon" />
                  <input
                    type="text"
                    className="nt-inline-search__input"
                    style={{ width: '260px' }}
                    value={connSearchText}
                    onChange={(e) => {
                      setConnSearchText(e.target.value);
                      setCurrentPage(1);
                    }}
                    placeholder={t('users.filter')}
                  />
                  {connSearchText && (
                    <button
                      type="button"
                      className="nt-inline-search__clear"
                      onClick={() => {
                        setConnSearchText('');
                        setCurrentPage(1);
                      }}
                      title={t('users.clearFilter')}
                    >
                      <Icon name="X" size={13} />
                    </button>
                  )}
                </div>

                <div className="nt-catalog-toolbar__right">
                  {totalPages > 1 && (
                    <Button variant="ghost" size="sm" onClick={togglePageConnections}>
                      {areAllPageSelected ? t('users.removePage') : t('users.page', { count: pagedConnections.length })}
                    </Button>
                  )}
                  {connSearchText.trim() && filteredConnections.length !== selectedUser.connections.length && (
                    <Button variant="ghost" size="sm" onClick={toggleFilteredConnections}>
                      {areAllFilteredSelected ? t('users.removeFilter') : t('users.filtered', { count: filteredConnections.length })}
                    </Button>
                  )}
                  <Button variant="secondary" size="sm" onClick={toggleAllUserConnections}>
                    {areAllUserConnectionsSelected ? t('users.deselectAll') : t('users.selectAll')}
                  </Button>
                </div>
              </div>

              {pagedConnections.length === 0 ? (
                <div className="nt-empty-inline">
                  <Icon name="Search" size={20} />
                  <p className="nt-empty-inline__title">{t('users.noMatchingConnections')}</p>
                </div>
              ) : (
                <ul className="nt-item-list">
                  {pagedConnections.map(conn => {
                    const type = conn.type || conn.data?.type;
                    const info = getTypeInfo(type, t);
                    const explicitBastion = Boolean(conn.data?.useBastionWallix && conn.data?.bastionUser);
                    const rawUserWallix = !explicitBastion && isWallixString(conn.data?.user || conn.data?.username)
                      ? (conn.data?.user || conn.data?.username)
                      : null;
                    const isBastion = explicitBastion || Boolean(rawUserWallix);
                    const bastionString = explicitBastion ? conn.data.bastionUser : rawUserWallix;
                    const host = isBastion
                      ? (conn.data?.targetServer || conn.data?.bastionHost || conn.data?.host || '')
                      : (conn.data?.host || conn.data?.hostname || conn.data?.server || conn.data?.targetServer || '');
                    const port = conn.data?.port;
                    const isChecked = selectedConnectionKeys.has(conn.key);
                    const hasPassword = Boolean(conn.data?.password);

                    return (
                      <li
                        key={conn.key}
                        className="nt-item-row"
                        style={{
                          cursor: 'pointer',
                          background: isChecked ? 'var(--nt-color-selected)' : 'transparent'
                        }}
                        onClick={() => toggleConnectionSelection(conn.key)}
                      >
                        <div className="nt-item-row__main">
                          <div onClick={(e) => e.stopPropagation()}>
                            <Checkbox
                              checked={isChecked}
                              onChange={() => toggleConnectionSelection(conn.key)}
                            />
                          </div>
                          <div className={`nt-item-row__icon ${isChecked ? 'is-accent' : ''}`}>
                            <Icon name={isBastion ? 'Shield' : info.icon} size={15} />
                          </div>
                          <div className="nt-item-row__info">
                            <div className="nt-item-row__title-line">
                              <span className="nt-item-row__name">
                                {conn.label || conn.data?.name || `${selectedUser.username}@${host}`}
                              </span>
                            </div>
                            <span className="nt-item-row__subtitle" style={{ fontFamily: 'var(--nt-font-mono)' }}>
                              {isBastion
                                ? (bastionString || host)
                                : `${host}${port ? `:${port}` : ''}${!host ? t('users.noHost') : ''}`}
                            </span>
                          </div>
                        </div>

                        <div className="nt-item-row__actions" onClick={(e) => e.stopPropagation()}>
                          {isBastion && <Badge variant="warning">Bastion</Badge>}
                          <Badge variant="neutral">{info.label}</Badge>
                          <Icon
                            name={hasPassword ? 'Lock' : 'LockOpen'}
                            size={14}
                            title={hasPassword ? t('users.passwordSaved') : t('users.noPassword')}
                            style={{ color: hasPassword ? 'var(--nt-color-success)' : 'var(--nt-color-warning)' }}
                          />
                          {onEditConnection && (
                            <Button
                              variant="ghost"
                              size="sm"
                              icon="Pencil"
                              iconOnly
                              title={t('users.editConnection')}
                              onClick={(e) => {
                                e.stopPropagation();
                                onEditConnection(conn);
                              }}
                            />
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {filteredConnections.length > 25 && (
                <div className="nt-paginator">
                  <span>
                    {t('users.showing', { from: (activePage - 1) * pageSize + 1, to: Math.min(activePage * pageSize, filteredConnections.length), total: filteredConnections.length })}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--nt-space-2)' }}>
                    <Button variant="ghost" size="sm" icon="ChevronLeft" iconOnly disabled={activePage <= 1} onClick={() => setCurrentPage(p => Math.max(1, p - 1))} title={t('users.previous')} />
                    <span>{t('users.pageOf', { page: activePage, total: totalPages })}</span>
                    <Button variant="ghost" size="sm" icon="ChevronRight" iconOnly disabled={activePage >= totalPages} onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} title={t('users.next')} />
                    <div className="nt-segmented">
                      {[25, 50, 100].map(sz => (
                        <button
                          key={sz}
                          type="button"
                          className={`nt-segmented__btn ${pageSize === sz ? 'is-active' : ''}`}
                          style={{ height: 22, padding: '0 7px', fontSize: 11 }}
                          onClick={() => {
                            setPageSize(sz);
                            setCurrentPage(1);
                          }}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </SettingsSection>
          </SettingsPage>
        )}
      </div>

      <AppDialog
        visible={changePasswordVisible}
        onHide={() => setChangePasswordVisible(false)}
        headerIcon="pi pi-lock"
        headerTitle={t('users.dialogTitle', { user: selectedUser?.username || '' })}
        size="md"
        draggable={false}
        confirmLabel={t('users.apply')}
        confirmIcon="pi pi-check"
        confirmDisabled={!newPassword || !confirmPassword}
        onConfirm={handleApplyPassword}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--nt-space-3)' }}>
          <p style={{ margin: 0, fontSize: 'var(--nt-text-base)', color: 'var(--nt-color-text-muted)' }}>
            {t('users.willUpdate', {
              count: selectedConnectionKeys.size,
              noun: selectedConnectionKeys.size === 1 ? t('users.connectionOne') : t('users.connectionMany'),
              user: selectedUser?.username
            })}
          </p>

          <div className="nt-field">
            <label className="nt-field__label">{t('users.newPassword')}</label>
            <Password
              value={newPassword}
              onChange={e => { setNewPassword(e.target.value); setPasswordError(''); }}
              feedback={false}
              toggleMask
              inputStyle={{ width: '100%' }}
              style={{ width: '100%' }}
              placeholder={t('users.enterNew')}
            />
          </div>

          <div className="nt-field">
            <label className="nt-field__label">{t('users.confirmPassword')}</label>
            <Password
              value={confirmPassword}
              onChange={e => { setConfirmPassword(e.target.value); setPasswordError(''); }}
              feedback={false}
              toggleMask
              inputStyle={{ width: '100%' }}
              style={{ width: '100%' }}
              placeholder={t('users.repeat')}
              onKeyDown={e => { if (e.key === 'Enter' && newPassword && confirmPassword) handleApplyPassword(); }}
            />
          </div>

          {passwordError && (
            <div style={{ color: 'var(--nt-color-danger)', fontSize: 'var(--nt-text-sm)' }}>
              {passwordError}
            </div>
          )}
        </div>
      </AppDialog>
    </div>
  );
};

export default UsersSettingsTab;
