import{c as i}from"./index-CRpbSOLo.js";/**
 * @license lucide-react v1.7.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const c=[["path",{d:"M10 11v6",key:"nco0om"}],["path",{d:"M14 11v6",key:"outv1u"}],["path",{d:"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6",key:"miytrc"}],["path",{d:"M3 6h18",key:"d0wm0j"}],["path",{d:"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",key:"e791ji"}]],h=i("trash-2",c);function r(e){return e.trim().replace(/\s+/g," ").toLowerCase()}function u(e,t){if(!e||!t)return null;const a=r(t);if(!a)return null;const n=e.filter(o=>!o.archivedAt&&r(o.siteName)===a);return n.length===1?n[0]:null}function m(e,t){const a=r(t);return(e??[]).some(n=>r(n.siteName)===a)}export{h as T,u as f,m as h,r as n};
