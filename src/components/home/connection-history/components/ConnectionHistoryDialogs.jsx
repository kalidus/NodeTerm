import React from 'react';
import ReactDOM from 'react-dom';
import favoriteGroupsStore from '../../../../utils/favoriteGroupsStore';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';

export const ConnectionHistoryDialogs = ({
	handleDeleteGroup,

	// Filter Config Dialog props
	showFilterConfig,
	setShowFilterConfig,
	allFilters,
	setAllFilters,

	// Create Group Dialog props
	showCreateGroupDialog,
	setShowCreateGroupDialog,
	newGroupName,
	setNewGroupName,
	newGroupColor,
	setNewGroupColor,
	handleCreateGroup,

	// Edit Group Menu props
	editingGroup,
	setEditingGroup,

	// Group Selector Dialog props
	showGroupSelector,
	setShowGroupSelector,
	connectionToFavorite,
	setConnectionToFavorite,
	customGroups = [],
	selectedGroupsForFav = [],
	toggleGroupForFavorite,
	handleRemoveFavoriteFromDialog,
	handleConfirmAddFavorite,
	toggleFavorite,
	loadConnectionHistory,
	isFavorite,

	// Edit Favorite Groups Dialog props
	showEditFavGroups,
	setShowEditFavGroups,
	editingFavorite,
	editSelectedGroups = [],
	toggleEditGroup,
	handleSaveEditGroups
}) => {
	const { t } = useTranslation('home');
	return (
		<>
			{/* Filter Configuration Dialog */}
			{showFilterConfig && ReactDOM.createPortal(
				<div className="create-group-overlay app-dialog-portal-mask" onClick={() => setShowFilterConfig(false)}>
					<div className="app-dialog create-group-dialog filter-config-dialog" onClick={(e) => e.stopPropagation()}>
						<div className="dialog-header">
							<h3><i className="pi pi-cog" /> {t('dialogs.configureFilters')}</h3>
							<button className="dialog-close" onClick={() => setShowFilterConfig(false)}>
								<i className="pi pi-times" />
							</button>
						</div>
						<div className="dialog-body">
							<p style={{ color: 'rgba(255,255,255,0.6)', margin: '0 0 16px', fontSize: '0.85rem' }}>
								{t('dialogs.configureFiltersHint')}
							</p>
							<div className="filter-config-list">
								{allFilters.map(filter => (
									<div
										key={filter.id}
										className={`filter-config-item ${filter.visible ? 'visible' : 'hidden'}`}
										style={{ '--item-color': filter.color }}
									>
										<div className="filter-config-info">
											{filter.isGroup && (
												<span className="filter-config-dot" style={{ background: filter.color }} />
											)}
											<i className={`pi ${filter.icon}`} style={{ color: filter.color }} />
											<span className="filter-config-label">{filter.label}</span>
											{filter.isProtocol && <span className="filter-config-type">{t('dialogs.protocol')}</span>}
											{filter.isGroup && <span className="filter-config-type">{t('dialogs.group')}</span>}
										</div>
										<button
											type="button"
											className={`filter-config-toggle ${filter.visible ? 'on' : 'off'}`}
											onClick={() => {
												if (filter.id !== 'all') {
													favoriteGroupsStore.setFilterVisibility(filter.id, !filter.visible);
													setAllFilters(favoriteGroupsStore.getAllFilters());
												}
											}}
											disabled={filter.id === 'all'}
											title={filter.id === 'all' ? t('dialogs.alwaysVisible') : (filter.visible ? t('dialogs.hide') : t('dialogs.show'))}
										>
											<i className={filter.visible ? 'pi pi-eye' : 'pi pi-eye-slash'} />
										</button>
									</div>
								))}
							</div>
						</div>
						<div className="dialog-footer">
							<button className="btn-create" onClick={() => setShowFilterConfig(false)}>
								<i className="pi pi-check" /> {t('dialogs.done')}
							</button>
							<button
								className="btn-cancel"
								onClick={() => {
									favoriteGroupsStore.resetFilterConfig();
									setAllFilters(favoriteGroupsStore.getAllFilters());
								}}
							>
								<i className="pi pi-refresh" /> {t('dialogs.restore')}
							</button>
						</div>
					</div>
				</div>,
				document.body
			)}

			{/* Create Group Dialog */}
			{showCreateGroupDialog && ReactDOM.createPortal(
				<div className="create-group-overlay app-dialog-portal-mask" onClick={() => setShowCreateGroupDialog(false)}>
					<div className="app-dialog create-group-dialog" onClick={(e) => e.stopPropagation()}>
						<div className="dialog-header">
							<h3>{t('dialogs.createGroup')}</h3>
							<button className="dialog-close" onClick={() => setShowCreateGroupDialog(false)}>
								<i className="pi pi-times" />
							</button>
						</div>
						<div className="dialog-body">
							<div className="form-field">
								<label>{t('dialogs.groupName')}</label>
								<input
									type="text"
									value={newGroupName}
									onChange={(e) => setNewGroupName(e.target.value)}
									placeholder={t('dialogs.groupNamePlaceholder')}
									autoFocus
									onKeyDown={(e) => e.key === 'Enter' && handleCreateGroup()}
								/>
							</div>
							<div className="form-field">
								<label>{t('dialogs.color')}</label>
								<div className="color-picker">
									{['#4fc3f7', '#ff6b35', '#81c784', '#FFB300', '#E91E63', '#9C27B0', '#00BCD4', '#FF5722'].map(c => (
										<button
											key={c}
											type="button"
											className={`color-option ${newGroupColor === c ? 'selected' : ''}`}
											style={{ background: c }}
											onClick={() => setNewGroupColor(c)}
										/>
									))}
								</div>
							</div>
						</div>
						<div className="dialog-footer">
							<button className="btn-create" onClick={handleCreateGroup} disabled={!newGroupName.trim()}>
								<i className="pi pi-check" /> {t('dialogs.create')}
							</button>
							<button className="btn-cancel" onClick={() => setShowCreateGroupDialog(false)}>
								{t('dialogs.cancel')}
							</button>
						</div>
					</div>
				</div>,
				document.body
			)}

			{/* Edit/Delete Group Menu */}
			{editingGroup && ReactDOM.createPortal(
				<div className="create-group-overlay app-dialog-portal-mask" onClick={() => setEditingGroup(null)}>
					<div className="app-dialog create-group-dialog small" onClick={(e) => e.stopPropagation()}>
						<div className="dialog-header">
							<h3>{t('dialogs.groupOptions', { name: editingGroup.name })}</h3>
							<button className="dialog-close" onClick={() => setEditingGroup(null)}>
								<i className="pi pi-times" />
							</button>
						</div>
						<div className="dialog-body">
							<button
								className="menu-option danger"
								onClick={() => {
									handleDeleteGroup(editingGroup.id);
									setEditingGroup(null);
								}}
							>
								<i className="pi pi-trash" /> {t('dialogs.deleteGroup')}
							</button>
						</div>
					</div>
				</div>,
				document.body
			)}

			{/* Group Selector Dialog */}
			{showGroupSelector && connectionToFavorite && ReactDOM.createPortal(
				<div className="create-group-overlay app-dialog-portal-mask" onClick={() => setShowGroupSelector(false)}>
					<div className="app-dialog create-group-dialog" onClick={(e) => e.stopPropagation()}>
						<div className="dialog-header">
							<h3>{isFavorite(connectionToFavorite) ? t('dialogs.editFavorite') : t('dialogs.addFavorite')}</h3>
							<button className="dialog-close" onClick={() => setShowGroupSelector(false)}>
								<i className="pi pi-times" />
							</button>
						</div>
						<div className="dialog-body">
							<p style={{ color: 'rgba(255,255,255,0.7)', margin: '0 0 16px', fontSize: '0.9rem' }}>
								{t('dialogs.selectGroupsFor')} <strong style={{ color: '#fff' }}>{connectionToFavorite.name}</strong>:
							</p>
							<div className="groups-selector">
								{customGroups.map(group => (
									<button
										key={group.id}
										type="button"
										className={`group-selector-item ${selectedGroupsForFav.includes(group.id) ? 'selected' : ''}`}
										onClick={() => toggleGroupForFavorite(group.id)}
										style={{ '--group-color': group.color }}
									>
										<span className="group-dot" style={{ background: group.color }} />
										<span>{group.name}</span>
										{selectedGroupsForFav.includes(group.id) && (
											<i className="pi pi-check" style={{ marginLeft: 'auto', color: group.color }} />
										)}
									</button>
								))}
							</div>
							{!customGroups.length && (
								<p style={{ color: 'rgba(255,255,255,0.5)', margin: '8px 0', fontSize: '0.8rem', fontStyle: 'italic' }}>
									{t('dialogs.noCustomGroups')}
								</p>
							)}
						</div>
						<div className="dialog-footer">
							<button className="btn-create" onClick={handleConfirmAddFavorite}>
								{isFavorite(connectionToFavorite) ? (
									<><i className="pi pi-save" /> {t('dialogs.save')}</>
								) : (
									<><i className="pi pi-star-fill" /> {t('dialogs.add')}</>
								)}
							</button>
							{isFavorite(connectionToFavorite) ? (
								<button
									className="btn-cancel"
									style={{ color: '#ff5252' }}
									onClick={handleRemoveFavoriteFromDialog}
								>
									<i className="pi pi-trash" style={{ marginRight: 6 }} />
									{t('dialogs.removeFav')}
								</button>
							) : (
								<button
									className="btn-cancel"
									onClick={() => {
										toggleFavorite?.(connectionToFavorite);
										loadConnectionHistory?.();
										setShowGroupSelector(false);
										setConnectionToFavorite(null);
									}}
								>
									{t('dialogs.noGroups')}
								</button>
							)}
						</div>
					</div>
				</div>,
				document.body
			)}

			{/* Edit Favorite Groups Dialog */}
			{showEditFavGroups && editingFavorite && ReactDOM.createPortal(
				<div className="create-group-overlay app-dialog-portal-mask" onClick={() => setShowEditFavGroups(false)}>
					<div className="app-dialog create-group-dialog" onClick={(e) => e.stopPropagation()}>
						<div className="dialog-header">
							<h3><i className="pi pi-folder" /> {t('dialogs.favoriteGroups')}</h3>
							<button className="dialog-close" onClick={() => setShowEditFavGroups(false)}>
								<i className="pi pi-times" />
							</button>
						</div>
						<div className="dialog-body">
							<p style={{ color: 'rgba(255,255,255,0.7)', margin: '0 0 16px', fontSize: '0.9rem' }}>
								{t('dialogs.assignToGroups')} <strong style={{ color: '#fff' }}>{editingFavorite.name}</strong> {t('dialogs.assignToGroupsSuffix')}
							</p>
							<div className="groups-selector">
								{customGroups.length > 0 ? (
									customGroups.map(group => (
										<button
											key={group.id}
											type="button"
											className={`group-selector-item ${editSelectedGroups.includes(group.id) ? 'selected' : ''}`}
											onClick={() => toggleEditGroup(group.id)}
											style={{ '--group-color': group.color }}
										>
											<span className="group-dot" style={{ background: group.color }} />
											<span>{group.name}</span>
											{editSelectedGroups.includes(group.id) && (
												<i className="pi pi-check" style={{ marginLeft: 'auto', color: group.color }} />
											)}
										</button>
									))
								) : (
									<div style={{ textAlign: 'center', padding: '20px', color: 'rgba(255,255,255,0.4)', fontSize: '0.9rem' }}>
										<i className="pi pi-info-circle" style={{ display: 'block', fontSize: '1.5rem', marginBottom: '8px' }} />
										{t('dialogs.noCustomGroupsCreated')}
									</div>
								)}
							</div>
						</div>
						<div className="dialog-footer">
							<button className="btn-create" onClick={handleSaveEditGroups}>
								<i className="pi pi-save" /> {t('dialogs.saveChanges')}
							</button>
							<button className="btn-cancel" onClick={() => setShowEditFavGroups(false)}>{t('dialogs.cancel')}</button>
						</div>
					</div>
				</div>,
				document.body
			)}
		</>
	);
};

export default ConnectionHistoryDialogs;
