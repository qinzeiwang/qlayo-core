import type {ReactNode} from 'react';
import './dialog-actions.css';

/** Secondary actions precede a single explicit commit or discard action. */
export function DialogActions({children}:{children:ReactNode}){
 return <footer className="dialog-actions">{children}</footer>;
}
