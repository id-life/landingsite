import { CONSENT_COOKIE, COUNT_EVERY_VISITOR, OPT_IN_COUNTRIES } from './config';
import { HERO_MODEL_URL } from '@/components/gl/heroAssetUrls';
import { PHONE_TREE_QUERY } from '@/styles/device-classes';

/**
 * The inline script rendered first in <head> of analytics builds (src/lib/analytics/HeadScript.tsx).
 * It runs during HTML parsing, before any tag can load, and:
 *  1. defines dataLayer and gtag and sets the Consent Mode v2 defaults (everything denied, wait_for_update 500),
 *     then Google signals and ad personalisation off (DATA-07), then replays a stored "granted" answer;
 *  2. records the landing URL, referrer and title (window.__landing), so a deferred tag still reports the right
 *     landing page and campaign;
 *  3. flags automation (navigator.webdriver, headless user agents), Global Privacy Control and the unmeasured draft
 *     review page (/content-review, see consent.ts). An automated browser gets no tag and is never a visitor; it
 *     sends one cookieless automation_visit beacon to /api/t instead, so scripts are counted apart from people;
 *  4. starts the /api/geo lookup the consent module needs;
 *  5. tracks the load stage and the time the page has been hidden (__idl.ht, plus __idl.hs while it is hidden, and
 *     __idl.h0 when it was hidden from the start; read for experience_ready's hidden_ms where the browser keeps no
 *     visibility entries) and, if a visitor who has seen the page hides or leaves it before it is shown (on a 3D page:
 *     before the loader has left the screen) and analytics is allowed, sends one cookieless load_abandon beacon to
 *     /api/t. A tab opened in the background and closed without being looked at sends nothing. The beacon is sent on
 *     the first hide, as a phone may never fire pagehide; a visitor who comes back to a finished load is told apart by
 *     the page load's id (__idl.lid), which every tracked event of the page also carries.
 *  6. remembers an enforced CSP block of the hero fetch. It can fire before the application starts (preload).
 *     Keep only the fact, never a blocked URL or policy. A report-only policy does not block anything.
 * No identifier is read or stored here: the page load id is random, made anew for every page load and kept nowhere.
 *
 * With COUNT_EVERY_VISITOR (the owner's decision, question 26, B) analytics storage is granted from the start for
 * every visitor, as on his site, and no region is looked up: steps 1's denied default and 4 apply only when the
 * regional consent is switched back on. Advertising storage stays denied.
 */
export function analyticsHeadScript({ everyone = COUNT_EVERY_VISITOR }: { everyone?: boolean } = {}) {
  const optIn = JSON.stringify(OPT_IN_COUNTRIES);
  const cookie = JSON.stringify(CONSENT_COOKIE);
  const analyticsDefault = everyone ? 'granted' : 'denied';
  return `(function(){var w=window,d=document,n=navigator;
if(!w.dataLayer)w.dataLayer=[];function gtag(){w.dataLayer.push(arguments);}w.gtag=gtag;
gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'${analyticsDefault}',wait_for_update:500});
gtag('set','allow_google_signals',false);gtag('set','allow_ad_personalization_signals',false);gtag('set','ads_data_redaction',true);
w.__landing={href:location.href,referrer:d.referrer,title:d.title,t0:Math.round(performance.now())};
var I=w.__idl=w.__idl||{stage:'html'};
d.addEventListener('securitypolicyviolation',function(e){if(e.isTrusted&&e.disposition==='enforce'&&e.effectiveDirective==='connect-src'&&e.blockedURI===location.origin+${JSON.stringify(HERO_MODEL_URL)})I.heroCsp=true;});
I.experience=/^\\/(portfolio|insights|spectrum|presence|digitaltwin|connect)?\\/?$/.test(location.pathname);
var wd=n.webdriver===true,hl=/Headless/i.test(n.userAgent||'');I.bot=wd||hl;
I.off=/^\\/content-review(\\/|$)/.test(location.pathname);
if(I.bot&&!I.off&&n.sendBeacon){try{n.sendBeacon('/api/t',new Blob([JSON.stringify({e:'automation_visit',sig:wd&&hl?'both':wd?'webdriver':'headless',path:location.pathname.slice(0,200)})],{type:'application/json'}));}catch(e){}}
I.gpc=n.globalPrivacyControl===true;
I.everyone=${everyone};
I.choice=null;try{var m=d.cookie.match(new RegExp('(?:^|; )'+${cookie}+'=([^;]*)'));if(m){var c=JSON.parse(decodeURIComponent(m[1]));I.choice=c.a==='g'?'granted':c.a==='d'?'denied':null;}}catch(e){}
if(I.choice==='granted'&&!I.gpc&&!I.bot)gtag('consent','update',{analytics_storage:'granted'});
var OPT=${optIn};
try{var r=sessionStorage.getItem('idl_region');if(r!==null)I.region=r;}catch(e){}
if(!I.everyone&&I.region===undefined&&w.fetch){I.geo=fetch('/api/geo',{credentials:'same-origin',cache:'no-store'}).then(function(res){return res.ok?res.json():{};}).then(function(j){I.region=typeof j.country==='string'?j.country.toUpperCase():'';try{sessionStorage.setItem('idl_region',I.region);}catch(e){}return I.region;},function(){I.region='';return '';});}
function allowed(){if(I.bot||I.off)return false;if(I.everyone)return true;if(I.gpc)return false;if(I.choice)return I.choice==='granted';return typeof I.region==='string'&&I.region!==''&&OPT.indexOf(I.region)<0;}
try{I.lid=crypto.randomUUID();}catch(e){I.lid=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);}
var sent=false,seen=d.visibilityState!=='hidden';I.hs=seen?null:0;I.ht=0;I.h0=!seen;function abandon(){if(sent||I.stage==='ready'||!seen)return;sent=true;if(!allowed()||!n.sendBeacon)return;
var b=JSON.stringify({e:'load_abandon',lid:I.lid,stage:I.stage,ms:Math.round(performance.now()),path:location.pathname.slice(0,200),layout:w.matchMedia&&w.matchMedia(${JSON.stringify(PHONE_TREE_QUERY)}).matches?'mobile':'desktop',conn:(n.connection&&n.connection.effectiveType)||''});
try{n.sendBeacon('/api/t',new Blob([b],{type:'application/json'}));}catch(e){}}
w.addEventListener('pagehide',abandon);d.addEventListener('visibilitychange',function(){var t=performance.now();if(d.visibilityState==='hidden'){if(I.hs==null)I.hs=t;abandon();}else{seen=true;if(I.hs!=null){I.ht+=t-I.hs;I.hs=null;}}});
w.addEventListener('load',function(){if(!I.experience)I.stage='ready';});
})();`;
}
