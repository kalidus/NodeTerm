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
  const labelSuffix = options.labelSuffix != null ? options.labelSuffix : ' (Copia)';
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

/**
 * Carpetas de primer nivel del vault del nodo (sin subcarpetas anidadas).
 * Excluye la carpeta padre actual si ella misma es principal.
 * @returns {Array<{ key: string, label: string }>}
 */
export function getTopLevelFoldersForNode(nodes, nodeKey) {
  const vaultId = findVaultIdForNode(nodes, nodeKey);
  const { locked, children } = getVaultTopLevelChildren(nodes, vaultId);
  if (locked) return [];

  const position = findNodePosition(nodes, nodeKey);
  const currentParentKey = position?.parentNode?.key ?? null;

  return children
    .filter((n) => n && isTreeFolderNode(n) && !isVaultRoot(n))
    .filter((n) => n.key !== currentParentKey)
    .map((n) => ({ key: n.key, label: n.label || n.key }));
}

export function duplicateErrorToastDetail(error) {
  switch (error) {
    case 'vault_locked':
      return 'Desbloquea el vault destino antes de duplicar.';
    case 'invalid_folder':
      return 'La carpeta destino no es válida.';
    case 'vault_not_found':
      return 'No se encontró el vault destino.';
    case 'not_found':
      return 'No se encontró la conexión original.';
    default:
      return 'No se pudo duplicar la conexión.';
  }
}
