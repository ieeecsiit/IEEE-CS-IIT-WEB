/** Shared motion helpers. Everything animated on this site is driven by anime.js. */

/** sessionStorage key: the intro plays once per browser session. */
export const INTRO_KEY = "ieeecs-intro-seen";

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Runs in <head> before first paint. It decides whether the intro plays and flags <html>, so the
 * overlay covers the page from the very first frame.
 *
 * The intro plays on the home page once per session, and every time a form page loads
 * (/forms?f=<name>: from its short link /f/<name>, the home page card, or the address typed in).
 * Never with reduced motion.
 * Open `/?intro` to force it on the home page (handy while tweaking it).
 */
export const introGateScript = `(function(){try{var d=document.documentElement,p=location.pathname;if(p.length>1&&p.slice(-1)==="/")p=p.slice(0,-1);var force=/[?&]intro(=|&|$)/.test(location.search);var home=p==="/"||p==="/index.html";var form=(p==="/forms"&&/[?&]f=/.test(location.search))||(p==="/volunteer"&&force);var always=force||form;if(!home&&!form)return;var seen=sessionStorage.getItem("${INTRO_KEY}");var reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;if((always||!seen)&&!reduce)d.classList.add("intro-active")}catch(e){}})()`;
