import React from 'react';
import FilterBadge from '../../../FilterBadge';
import { CyberConnectionList, usePanelBreakpoints } from './CyberConnectionList';
import { useTranslation } from '../../../../i18n/hooks/useTranslation';

export const HomeRecentsPanel = ({
	activeRecentFilters = { protocols: [], groups: [], states: [] },
	getActiveFilterCount,
	getFilterLabel,
	getFilterColor,
	getFilterIcon,
	handleRemoveFilter,
	filteredRecentsForDisplay = [],
	activeIds,
	onConnectToHistory,
	onEdit,
	handleToggleFavoriteWithGroup,
	onOpenFilter,
	filterOpen = false
}) => {
	const { t } = useTranslation('home');
	const activeCount = getActiveFilterCount ? getActiveFilterCount(activeRecentFilters) : 0;
	const { ref, className: breakpointClass } = usePanelBreakpoints();
	const count = filteredRecentsForDisplay.length;

	return (
		<div
			ref={ref}
			className={`cyber-sessions-panel-body ${breakpointClass}`.trim()}
		>
			{activeCount > 0 && (
				<div className="cyber-sessions-chips-bar">
					{activeRecentFilters.protocols?.map(filterId => (
						<FilterBadge
							key={`protocol-${filterId}`}
							label={getFilterLabel('protocols', filterId)}
							color={getFilterColor('protocols', filterId)}
							icon={getFilterIcon('protocols', filterId)}
							type="protocol"
							onRemove={() => handleRemoveFilter('recents', 'protocols', filterId)}
							compact
						/>
					))}
					{activeRecentFilters.groups?.map(filterId => (
						<FilterBadge
							key={`group-${filterId}`}
							label={getFilterLabel('groups', filterId)}
							color={getFilterColor('groups', filterId)}
							icon={getFilterIcon('groups', filterId)}
							type="group"
							onRemove={() => handleRemoveFilter('recents', 'groups', filterId)}
							compact
						/>
					))}
					{activeRecentFilters.states?.map(filterId => (
						<FilterBadge
							key={`state-${filterId}`}
							label={getFilterLabel('states', filterId)}
							color={getFilterColor('states', filterId)}
							icon={getFilterIcon('states', filterId)}
							type="state"
							onRemove={() => handleRemoveFilter('recents', 'states', filterId)}
							compact
						/>
					))}
				</div>
			)}
			<CyberConnectionList
				connections={filteredRecentsForDisplay}
				accent="#2196F3"
				title={t('search.recentSessionsTitle', { count: count.toString().padStart(2, '0') })}
				subtitle={t('search.recentHistory')}
				headerRight={onOpenFilter ? (
					<button
						type="button"
						className={`cyber-sessions-filter-btn${(filterOpen || activeCount > 0) ? ' active' : ''}`}
						onClick={(e) => {
							e.stopPropagation();
							onOpenFilter(e);
						}}
						title={filterOpen ? t('search.closeFilters') : t('search.filterRecents')}
					>
						<i className={`pi ${activeCount > 0 ? 'pi-filter-fill' : 'pi-filter'}`} />
						{activeCount > 0 && <span>{activeCount}</span>}
					</button>
				) : null}
				emptyMessage={t('search.noRecentSessions')}
				activeIds={activeIds}
				onConnect={onConnectToHistory}
				onEdit={onEdit}
				onToggleFav={handleToggleFavoriteWithGroup}
				showTime
				showFav
				itemKeyPrefix="recent"
				hudClassName="cyber-sessions-hud"
			/>
		</div>
	);
};

export default HomeRecentsPanel;
