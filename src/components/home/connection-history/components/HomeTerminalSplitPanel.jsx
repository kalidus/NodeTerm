import React from 'react';
import FilterBadge from '../../../FilterBadge';
import StandaloneStatusBar from '../../../StandaloneStatusBar';
import { appConfirm } from '../../../ui/AppConfirm';
import { CyberConnectionList, usePanelBreakpoints } from './CyberConnectionList';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';

const SplitSessionsList = ({
	connections,
	splitView,
	activeIds,
	onConnectToHistory,
	onEdit,
	handleToggleFavoriteWithGroup
}) => {
	const { t } = useTranslation('home');
	const { ref, className: breakpointClass } = usePanelBreakpoints(220);

	return (
		<div
			ref={ref}
			className={`cyber-sessions-panel-body ${breakpointClass}`.trim()}
			style={{
				display: 'flex',
				flexDirection: 'column',
				flex: 1,
				minHeight: 0,
				height: '100%'
			}}
		>
			<CyberConnectionList
				connections={connections}
				accent={splitView === 'favorites' ? '#FFD700' : '#2196F3'}
				title=""
				subtitle=""
				emptyMessage={splitView === 'favorites' ? t('split.emptyFavorites') : t('split.emptyRecents')}
				activeIds={activeIds}
				onConnect={onConnectToHistory}
				onEdit={onEdit}
				onToggleFav={handleToggleFavoriteWithGroup}
				showTime={splitView !== 'favorites'}
				showFav
				itemKeyPrefix={`split-${splitView}`}
				hudClassName="cyber-sessions-hud"
			/>
		</div>
	);
};

export const HomeTerminalSplitPanel = ({
	children,
	splitOpen,
	setSplitOpen,
	splitView,
	setSplitView,
	splitWidth,
	handleSplitDragStart,
	splitBodyRef,
	filteredFavorites = [],
	filteredRecentsForDisplay = [],
	activeFavFilters = { protocols: [], groups: [], states: [] },
	activeRecentFilters = { protocols: [], groups: [], states: [] },
	getActiveFilterCount,
	getFilterLabel,
	getFilterColor,
	getFilterIcon,
	handleRemoveFilter,
	onOpenFilter,
	filterOpen = false,
	clearRecents,
	isFavorite,
	activeIds = new Set(),
	onConnectToHistory,
	onEdit,
	handleToggleFavoriteWithGroup,
	statusBarVisible = false,
	isActiveTab = true,
	fontFamily,
	terminalTheme = {}
}) => {
	const { t } = useTranslation('home');
	const splitContext = splitView === 'favorites' ? 'favorites' : 'recents';
	const activeFilters = splitView === 'favorites' ? activeFavFilters : activeRecentFilters;
	const activeCount = getActiveFilterCount ? getActiveFilterCount(activeFilters) : 0;

	return (
		<div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
			<div
				ref={splitBodyRef}
				style={{ display: 'flex', flex: 1, minHeight: 0, overflow: 'hidden' }}
			>
				<div style={{ flex: 1, minWidth: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
					{children}
				</div>

				{splitOpen && (() => {
					const splitConnections = splitView === 'favorites' ? filteredFavorites : filteredRecentsForDisplay;
					const panelW = splitWidth !== null
						? splitWidth
						: (splitBodyRef.current ? splitBodyRef.current.getBoundingClientRect().width * 0.25 : 220);
					return (
						<>
							<div
								onMouseDown={handleSplitDragStart}
								style={{
									width: 4,
									height: '100%',
									cursor: 'col-resize',
									flexShrink: 0,
									background: 'rgba(255,255,255,0.06)',
									transition: 'background 0.15s'
								}}
								onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.2)'}
								onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.06)'}
								title={t('split.resize')}
							/>
							<div style={{
								width: panelW,
								minWidth: 160,
								maxWidth: '60%',
								flexShrink: 0,
								display: 'flex',
								flexDirection: 'column',
								overflow: 'hidden'
							}}>
								<div style={{
									display: 'flex',
									alignItems: 'center',
									gap: 2,
									padding: '4px 8px',
									borderBottom: `1px solid rgba(255,255,255,0.06)`,
									flexShrink: 0
								}}>
									<button
										onClick={() => setSplitView('recent')}
										style={{
											flex: 1,
											padding: '3px 5px',
											border: 'none',
											borderRadius: 3,
											cursor: 'pointer',
											fontSize: '0.7rem',
											fontFamily: 'inherit',
											background: splitView === 'recent' ? 'rgba(79,195,247,0.14)' : 'transparent',
											color: splitView === 'recent' ? '#4fc3f7' : 'rgba(255,255,255,0.35)',
											fontWeight: splitView === 'recent' ? 700 : 400,
											display: 'flex',
											alignItems: 'center',
											justifyContent: 'center',
											gap: 3
										}}
									>
										<i className="pi pi-clock" style={{ fontSize: '0.65rem' }} /> {t('split.recents')}
									</button>
									<button
										onClick={() => setSplitView('favorites')}
										style={{
											flex: 1,
											padding: '3px 5px',
											border: 'none',
											borderRadius: 3,
											cursor: 'pointer',
											fontSize: '0.7rem',
											fontFamily: 'inherit',
											background: splitView === 'favorites' ? 'rgba(255,215,0,0.1)' : 'transparent',
											color: splitView === 'favorites' ? '#FFD700' : 'rgba(255,255,255,0.35)',
											fontWeight: splitView === 'favorites' ? 700 : 400,
											display: 'flex',
											alignItems: 'center',
											justifyContent: 'center',
											gap: 3
										}}
									>
										<i className="pi pi-star" style={{ fontSize: '0.65rem' }} /> {t('split.favorites')}
									</button>
									<button
										onClick={() => setSplitOpen(false)}
										title={t('split.close')}
										style={{
											padding: '3px 5px',
											border: 'none',
											borderRadius: 3,
											cursor: 'pointer',
											background: 'transparent',
											color: 'rgba(255,255,255,0.2)',
											fontSize: '0.6rem',
											flexShrink: 0
										}}
										onMouseEnter={e => e.currentTarget.style.color = '#ff5f56'}
										onMouseLeave={e => e.currentTarget.style.color = 'rgba(255,255,255,0.2)'}
									>
										<i className="pi pi-times" />
									</button>
								</div>
								<div style={{
									display: 'flex',
									alignItems: 'center',
									justifyContent: 'space-between',
									padding: '2px 8px',
									fontSize: '0.62rem',
									color: 'rgba(255,255,255,0.25)',
									fontFamily: "'Fira Code', monospace",
									borderBottom: `1px solid rgba(255,255,255,0.04)`,
									flexShrink: 0
								}}>
									<div>
										<span style={{ color: 'rgba(255,255,255,0.4)' }}>~</span>/{splitView === 'favorites' ? 'favorites' : 'recent'} · {splitConnections.length}
									</div>
									<div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
										<button
											className="split-header-filter-btn"
											onClick={(e) => {
												e.stopPropagation();
												onOpenFilter?.(splitContext, e);
											}}
											style={{
												background: 'transparent',
												border: 'none',
												color: (filterOpen || activeCount > 0) ? '#4fc3f7' : 'rgba(255,255,255,0.4)',
												cursor: 'pointer',
												padding: '2px',
												display: 'flex',
												alignItems: 'center',
												transition: 'color 0.2s'
											}}
											title={filterOpen ? t('split.closeFilters') : t('split.filterProtocol')}
											onMouseEnter={e => e.currentTarget.style.color = '#4fc3f7'}
											onMouseLeave={e => e.currentTarget.style.color = (filterOpen || activeCount > 0) ? '#4fc3f7' : 'rgba(255,255,255,0.4)'}
										>
											<i className={activeCount > 0 ? "pi pi-filter-fill" : "pi pi-filter"} style={{ fontSize: '0.65rem' }} />
										</button>

										{splitView === 'recent' && (
											<button
												type="button"
												aria-label={t('split.clearRecents')}
												onClick={(e) => {
													e.stopPropagation();
													appConfirm({
														header: t('split.clearRecentsHeader'),
														message: t('split.clearRecentsMessage'),
														severity: 'warn',
														acceptLabel: t('split.clear'),
														rejectLabel: t('split.cancel'),
														accept: () => clearRecents?.()
													});
												}}
												style={{
													background: 'transparent',
													border: 'none',
													color: 'rgba(255,255,255,0.4)',
													cursor: 'pointer',
													padding: '2px',
													display: 'flex',
													alignItems: 'center',
													transition: 'color 0.2s'
												}}
												title={t('split.clearRecents')}
												onMouseEnter={e => e.currentTarget.style.color = '#ff5f56'}
												onMouseLeave={e => e.currentTarget.style.color = 'rgba(255,255,255,0.4)'}
											>
												<i className="pi pi-trash" style={{ fontSize: '0.65rem' }} />
											</button>
										)}
									</div>
								</div>
								{activeCount > 0 && (
									<div style={{
										display: 'flex',
										flexWrap: 'wrap',
										gap: '4px',
										padding: '4px 8px',
										borderBottom: `1px solid rgba(255,255,255,0.04)`,
										background: 'rgba(255,255,255,0.02)',
										flexShrink: 0
									}}>
										{activeFilters.protocols?.map(filterId => (
											<FilterBadge
												key={`protocol-${filterId}`}
												label={getFilterLabel('protocols', filterId)}
												color={getFilterColor('protocols', filterId)}
												icon={getFilterIcon('protocols', filterId)}
												type="protocol"
												onRemove={() => handleRemoveFilter(splitView === 'favorites' ? 'favorites' : 'recents', 'protocols', filterId)}
												compact
											/>
										))}
										{activeFilters.groups?.map(filterId => (
											<FilterBadge
												key={`group-${filterId}`}
												label={getFilterLabel('groups', filterId)}
												color={getFilterColor('groups', filterId)}
												icon={getFilterIcon('groups', filterId)}
												type="group"
												onRemove={() => handleRemoveFilter(splitView === 'favorites' ? 'favorites' : 'recents', 'groups', filterId)}
												compact
											/>
										))}
										{activeFilters.states?.map(filterId => (
											<FilterBadge
												key={`state-${filterId}`}
												label={getFilterLabel('states', filterId)}
												color={getFilterColor('states', filterId)}
												icon={getFilterIcon('states', filterId)}
												type="state"
												onRemove={() => handleRemoveFilter(splitView === 'favorites' ? 'favorites' : 'recents', 'states', filterId)}
												compact
											/>
										))}
									</div>
								)}
								<div style={{
									flex: 1,
									minHeight: 0,
									height: '100%',
									overflow: 'hidden',
									display: 'flex',
									flexDirection: 'column'
								}}>
									<SplitSessionsList
										connections={splitConnections}
										splitView={splitView}
										activeIds={activeIds}
										onConnectToHistory={onConnectToHistory}
										onEdit={onEdit}
										handleToggleFavoriteWithGroup={handleToggleFavoriteWithGroup}
									/>
								</div>
							</div>
						</>
					);
				})()}
			</div>

			{statusBarVisible && isActiveTab && (
				<StandaloneStatusBar
					visible={true}
					fontFamily={fontFamily}
					style={{
						position: 'relative',
						bottom: 'auto',
						left: 'auto',
						right: 'auto',
						width: '100%',
						zIndex: 5,
						borderTop: `1px solid ${terminalTheme.brightBlack ? terminalTheme.brightBlack + '33' : 'rgba(255,255,255,0.05)'}`,
						marginTop: 'auto'
					}}
				/>
			)}
		</div>
	);
};

export default HomeTerminalSplitPanel;
