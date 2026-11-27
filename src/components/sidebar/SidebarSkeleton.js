import React from 'react';
import Skeleton from '../ui/Skeleton';

/** Skeleton loader para simular árbol de directorios. */
const SidebarSkeleton = () => <Skeleton variant="tree" rows={6} surface="sidebar" />;

export default SidebarSkeleton;
