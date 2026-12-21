/* Popup « Recevoir la démo » : une fois par visiteur, puis pas avant 30 jours. */
(function () {
	'use strict';
	var d = document.getElementById('duonid-demo');
	if (!d || typeof d.showModal !== 'function') return;
	var f = d.querySelector('form');
	var CLE = 'duonid_demo_vu';
	var JOURS = 30;

	function vuRecemment() {
		try {
			var t = parseInt(localStorage.getItem(CLE) || '0', 10);
			return t && Date.now() - t < JOURS * 864e5;
		} catch (e) { return true; } // Stockage refusé : on ne force pas le popup.
	}
	function noterVu() { try { localStorage.setItem(CLE, String(Date.now())); } catch (e) { /* rien */ } }
	function voir(sel, oui) { d.querySelectorAll(sel).forEach(function (e) { e.hidden = !oui; }); }

	function ouvrir(auto) {
		if (d.open) return;
		// Jamais par-dessus une autre fenêtre (liste d'attente, bandeau de consentement).
		if (auto && (document.querySelector('dialog[open]') || document.querySelector('#duonid-consent:not([hidden])'))) return;
		voir('.duonid-attente__champ', true);
		voir('.duonid-attente__ok,.duonid-attente__erreur', false);
		d.showModal();
		noterVu();
		if (!auto) f.email.focus();
	}

	document.addEventListener('click', function (e) {
		var a = e.target.closest('a[href$="#duonid-demo"]');
		if (!a) return;
		e.preventDefault();
		ouvrir(false);
	});

	if (!vuRecemment()) {
		var fait = false;
		var auto = function () {
			if (fait) return;
			fait = true;
			window.removeEventListener('scroll', auScroll);
			document.removeEventListener('mouseout', auDepart);
			ouvrir(true);
		};
		var auScroll = function () {
			var h = document.documentElement;
			if (h.scrollTop + window.innerHeight >= h.scrollHeight * 0.5) auto();
		};
		var auDepart = function (e) { if (!e.relatedTarget && e.clientY <= 0) auto(); };
		setTimeout(function () {
			window.addEventListener('scroll', auScroll, { passive: true });
			document.addEventListener('mouseout', auDepart);
		}, 8000);
		setTimeout(auto, 25000);
	}

	d.addEventListener('click', function (e) {
		if (e.target === d || e.target.closest('[data-fermer]')) d.close();
	});

	f.addEventListener('submit', function (e) {
		e.preventDefault();
		var b = f.querySelector('[type=submit]');
		b.disabled = true;
		voir('.duonid-attente__erreur', false);
		fetch(f.getAttribute('action'), { method: 'POST', body: new FormData(f), headers: { 'X-DuoNid': '1' }, credentials: 'same-origin' })
			.then(function (r) { return r.json(); })
			.then(function (r) {
				if (!r.ok) throw new Error('refus');
				voir('.duonid-attente__champ', false);
				voir('.duonid-attente__ok', true);
				f.reset();
				var c = (window.duonidConsentement && window.duonidConsentement.lire()) || {};
				if (c.mesure && window.gtag) window.gtag('event', 'demande_demo');
				if (c.pub && window.fbq) window.fbq('track', 'Lead');
			})
			.catch(function () { voir('.duonid-attente__erreur', true); })
			.finally(function () { b.disabled = false; });
	});
})();
