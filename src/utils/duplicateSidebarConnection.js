/**
 * Duplicación de conexiones del sidebar: misma carpeta, raíz de vault u otra carpeta.
 */
import {
  DEFAULT_VAULT_ID,
  isVaultRoot,
  getVaultRootId,
  findVaultIdForNode
} from '../shared/vault-connection-trees';
import { isTreeFolderNode, findNodeInTree } from './treeDragDrop';
import { translate } from '../i18n/translate';

function inferKeyPrefix(node) {
  const type = String(node?.data?.type || node?.type || 'ssh').toLowerCase();
  if (type === 'rdp' || type === 'rdp-guacamole' || type === 'web-rdp') return 'rdp';
  if (type === 'vnc' || type === 'vnc-guacamole' || type === 'web-vnc') return 'vnc';
  if (type === 'ssh-tunnel') return 'ssh-tunnel';
  return 'ssh';
}

/**
 * Clona un nodo de conexión con nueva key/uid y sufijo en el label.
 * @param {object} node
 * @param {{ keyPrefix?: string, labelSuffix?: string, dataTransform?: (data: object) => object }} [options]
 */
export function createDuplicatedConnectionNode(node, options = {}) {
  const prefix = options.keyPrefix || inferKeyPrefix(node);
  const labelSuffix = options.labelSuffix != null ? options.labelSuffix : ` (${translate('common.sidebarUi.copySuffix')})`;
  const newKey = `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1000000)}`;
  let data = { ...(node.data || {}) };
  if (typeof options.dataTransform === 'function') {
    data = { ...data, ...options.dataTransform(data) };
  }
  return {
    ...node,
    key: newKey,
    uid: newKey,
    label: `${node.label}${labelSuffix}`,
    data
  };
}

function findNodePosition(nodes, targetKey) {
  if (!Array.isArray(nodes) || targetKey == null) return null;
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i]?.key === targetKey) {
      return { parentNodes: nodes, index: i, parentNode: null };
    }
    if (Array.isArray(nodes[i]?.children)) {
      for (let j = 0; j < nodes[i].children.length; j++) {
        if (nodes[i].children[j]?.key === targetKey) {
          return { parentNodes: nodes[i].children, index: j, parentNode: nodes[i] };
        }
      }
      const found = findNodePosition(nodes[i].children, targetKey);
      if (found) return found;
    }
  }
  return null;
}

function getVaultTopLevelChildren(nodes, vaultId) {
  const list = Array.isArray(nodes) ? nodes : [];
  const vaultRoot = list.find((n) => isVaultRoot(n) && getVaultRootId(n) === vaultId);
  if (vaultRoot) {
    if (vaultRoot.data?.locked) return { locked: true, children: [], vaultRoot };
    return {
      locked: false,
      children: Array.isArray(vaultRoot.children) ? vaultRoot.children : [],
      vaultRoot
    };
  }
  if (vaultId === DEFAULT_VAULT_ID) {
    return {
      locked: false,
      children: list.filter((n) => !isVaultRoot(n)),
      vaultRoot: null
    };
  }
  return { locked: false, children: [], vaultRoot: null };
}

function insertAtVaultRoot(nodesCopy, vaultId, duplicatedNode) {
  const { locked, vaultRoot } = getVaultTopLevelChildren(nodesCopy, vaultId);
  if (locked) return { ok: false, error: 'vault_locked' };

  if (vaultRoot) {
    vaultRoot.children = vaultRoot.children || [];
    vaultRoot.children.unshift(duplicatedNode);
    return { ok: true };
  }

  if (vaultId === DEFAULT_VAULT_ID) {
    nodesCopy.unshift(duplicatedNode);
    return { ok: true };
  }

  return { ok: false, error: 'vault_not_found' };
}

/**
 * Inserta la copia en nodesCopy (mutación in-place sobre la copia profunda).
 *
 * options.targetParentKey:
 * - ausente → justo después del original (comportamiento actual)
 * - null → raíz del vault del nodo origen
 * - string → al inicio de esa carpeta
 *
 * @returns {{ ok: boolean, error?: string }}
 */
export function insertDuplicatedNode(nodesCopy, sourceNode, duplicatedNode, options = {}) {
  if (!Array.isArray(nodesCopy) || !sourceNode || !duplicatedNode) {
    return { ok: false, error: 'invalid_args' };
  }

  const hasTarget = Object.prototype.hasOwnProperty.call(options || {}, 'targetParentKey');
  if (!hasTarget) {
    const position = findNodePosition(nodesCopy, sourceNode.key);
    if (!position) return { ok: false, error: 'not_found' };
    position.parentNodes.splice(position.index + 1, 0, duplicatedNode);
    return { ok: true };
  }

  const targetParentKey = options.targetParentKey;
  if (targetParentKey == null) {
    const vaultId = findVaultIdForNode(nodesCopy, sourceNode.key);
    return insertAtVaultRoot(nodesCopy, vaultId, duplicatedNode);
  }

  const folder = findNodeInTree(nodesCopy, targetParentKey);
  if (!folder || !isTreeFolderNode(folder)) {
    return { ok: false, error: 'invalid_folder' };
  }
  if (isVaultRoot(folder) && folder.data?.locked) {
    return { ok: false, error: 'vault_locked' };
  }

  folder.children = folder.children || [];
  folder.children.unshift(duplicatedNode);
  return { ok: true };
}

function toFolderOption(n) {
  return { key: n.key, label: n.label || n.key };
}

function listDirectChildFolders(folderNode, excludeKey = null) {
  const kids = Array.isArray(folderNode?.children) ? folderNode.children : [];
  return kids
    .filter((n) => n && isTreeFolderNode(n) && !isVaultRoot(n))
    .filter((n) => excludeKey == null || n.key !== excludeKey)
    .map(toFolderOption);
}

/**
 * Carpetas de primer nivel del vault + sus subcarpetas directas (un nivel).
 * @returns {Array<{ key: string, label: string, children: Array<{ key: string, label: string }> }>}
 */
export function getTopLevelFoldersForNode(nodes, nodeKey) {
  const vaultId = findVaultIdForNode(nodes, nodeKey);
  const { locked, children } = getVaultTopLevelChildren(nodes, vaultId);
  if (locked) return [];

  const position = findNodePosition(nodes, nodeKey);
  const currentParentKey = position?.parentNode?.key ?? null;

  return children
    .filter((n) => n && isTreeFolderNode(n) && !isVaultRoot(n))
    .map((n) => ({
      ...toFolderOption(n),
      // Si la conexión está dentro de esta principal, no listar la carpeta actual otra vez
      children: listDirectChildFolders(
        n,
        currentParentKey && n.key !== currentParentKey ? currentParentKey : null
      )
    }))
    // Si el padre actual ES la principal, no la ocultamos: el usuario puede
    // elegir subcarpetas; "En esta carpeta" ya cubre quedarse ahí.
    .filter((opt) => opt.key !== currentParentKey || opt.children.length > 0);
}

/**
 * Carpetas hermanas de la carpeta que contiene al nodo (mismo nivel).
 * Ejemplo: dentro de DOMINIO → WEB, VULNERABILIDADES, …
 * Si el padre ya es una principal del vault, devuelve [] (esas se eligen
 * en el flyout de la principal, para no mezclar con otras principales).
 * @returns {Array<{ key: string, label: string }>}
 */
export function getSiblingFoldersForNode(nodes, nodeKey) {
  const position = findNodePosition(nodes, nodeKey);
  const parent = position?.parentNode;
  if (!parent || isVaultRoot(parent) || !isTreeFolderNode(parent)) return [];

  const grandPos = findNodePosition(nodes, parent.key);
  const grandparent = grandPos?.parentNode;
  // Solo hermanas bajo una carpeta intermedia (no bajo la raíz del vault)
  if (!grandparent || isVaultRoot(grandparent) || !isTreeFolderNode(grandparent)) {
    return [];
  }

  return listDirectChildFolders(grandparent, parent.key);
}

export function duplicateErrorToastDetail(error) {
  switch (error) {
    case 'vault_locked':
      return translate('common.duplicate.vaultLocked');
    case 'invalid_folder':
      return translate('common.duplicate.invalidFolder');
    case 'vault_not_found':
      return translate('common.duplicate.vaultNotFound');
    case 'not_found':
      return translate('common.duplicate.notFound');
    default:
      return translate('common.duplicate.failed');
  }
}
