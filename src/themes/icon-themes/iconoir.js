import React from 'react';

const theme = {
  name: "Iconoir",
  icons: {
    "folder": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" aria-hidden="true"><path d="M2 11V4.6C2 4.26863 2.26863 4 2.6 4H8.77805C8.92127 4 9.05977 4.05124 9.16852 4.14445L12.3315 6.85555C12.4402 6.94876 12.5787 7 12.722 7H21.4C21.7314 7 22 7.26863 22 7.6V11M2 11V19.4C2 19.7314 2.26863 20 2.6 20H21.4C21.7314 20 22 19.7314 22 19.4V11M2 11H22" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/></svg>,
    "folderOpen": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3.4 8.1V5.8A1.6 1.6 0 0 1 5 4.2h4.1L11.4 6.5h7.6A1.6 1.6 0 0 1 20.6 8.1V9.4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /><path d="M3.5 10.1h17.2l-2.1 8.2a1.5 1.5 0 0 1-1.5 1.1H5.3A1.6 1.6 0 0 1 3.7 17.6L3.5 10.1z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>,
    "ssh": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" aria-hidden="true"><path d="M13 17H20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/>
<path d="M5 7L10 12L5 17" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/></svg>,
    "rdp": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" aria-hidden="true"><path d="M2 21L17 21" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/>
<path d="M21 21L22 21" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/>
<path d="M2 16.4V3.6C2 3.26863 2.26863 3 2.6 3H21.4C21.7314 3 22 3.26863 22 3.6V16.4C22 16.7314 21.7314 17 21.4 17H2.6C2.26863 17 2 16.7314 2 16.4Z" stroke="currentColor" strokeWidth="1.5"/></svg>,
    "vnc": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" aria-hidden="true"><path d="M7 22L17 22" stroke="currentColor"   strokeLinecap="round" strokeLinejoin="round"/>
<path d="M2 17V4C2 2.89543 2.89543 2 4 2H20C21.1046 2 22 2.89543 22 4V17C22 18.1046 21.1046 19 20 19H4C2.89543 19 2 18.1046 2 17Z" stroke="currentColor"  />
<path d="M9 10.5L11 12.5L15 8.5" stroke="currentColor"   strokeLinecap="round" strokeLinejoin="round"/></svg>,
    "file": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" aria-hidden="true"><path d="M4 21.4V2.6C4 2.26863 4.26863 2 4.6 2H16.2515C16.4106 2 16.5632 2.06321 16.6757 2.17574L19.8243 5.32426C19.9368 5.43679 20 5.5894 20 5.74853V21.4C20 21.7314 19.7314 22 19.4 22H4.6C4.26863 22 4 21.7314 4 21.4Z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/>
<path d="M8 10L16 10" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/>
<path d="M8 18L16 18" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/>
<path d="M8 14L12 14" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/>
<path d="M16 2V5.4C16 5.73137 16.2686 6 16.6 6H20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/></svg>,
    "sftp": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" aria-hidden="true"><path d="M16 12H17.4C17.7314 12 18 12.2686 18 12.6V19.4C18 19.7314 17.7314 20 17.4 20H6.6C6.26863 20 6 19.7314 6 19.4V12.6C6 12.2686 6.26863 12 6.6 12H8M16 12V8C16 6.66667 15.2 4 12 4C8.8 4 8 6.66667 8 8V12M16 12H8" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/></svg>,
    "ftp": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" aria-hidden="true"><path d="M6 20L18 20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/>
<path d="M12 16V4M12 4L15.5 7.5M12 4L8.5 7.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/></svg>,
    "scp": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" aria-hidden="true"><path d="M6 20L18 20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/>
<path d="M12 4V16M12 16L15.5 12.5M12 16L8.5 12.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/></svg>,
    "password": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" aria-hidden="true"><path d="M10 12C10 14.2091 8.20914 16 6 16C3.79086 16 2 14.2091 2 12C2 9.79086 3.79086 8 6 8C8.20914 8 10 9.79086 10 12ZM10 12H22V15" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/>
<path d="M18 12V15" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round"/></svg>,
    "ssh-tunnel": <svg width="20" height="20" viewBox="0 0 24 24" fill="none" strokeWidth="1.5" aria-hidden="true"><rect x="3" y="2" width="7" height="5" rx="0.6" stroke="currentColor" strokeWidth="1.5"/>
<rect x="8.5" y="17" width="7" height="5" rx="0.6" stroke="currentColor" strokeWidth="1.5"/>
<rect x="14" y="2" width="7" height="5" rx="0.6" stroke="currentColor" strokeWidth="1.5"/>
<path d="M6.5 7V10.5C6.5 11.6046 7.39543 12.5 8.5 12.5H15.5C16.6046 12.5 17.5 11.6046 17.5 10.5V7" stroke="currentColor" strokeWidth="1.5"/>
<path d="M12 12.5V17" stroke="currentColor" strokeWidth="1.5"/></svg>
  }
};

export default theme;
