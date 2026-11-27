import React from 'react';
import '../../styles/components/ui/controls.css';

/**
 * Representación visual de una tecla o combinación de teclado.
 */
const Kbd = ({ children, className = '' }) => (
  <kbd className={`nt-kbd ${className}`.trim()}>{children}</kbd>
);

export default Kbd;
