/* DuoNid : consentement avant toute mesure, et transmission du code d'affilié vers l'application. */
(function () {
	'use strict';
	var C = window.duonidConfig || {};
	var NOM = 'duonid_consent';
	var DUREE = 60 * 60 * 24 * 182; // 6 mois, en secondes.
	var charge = { mesure: false, pub: false };

	function lire() {
		var m = document.cookie.match(/(?:^|; )duonid_consent=([^;]*)/);
		if (!m) return null;
		var v = decodeURIComponent(m[1]).split('.');
		if (v[0] !== 'v' + (C.version || 1)) return null;
		return { mesure: v[1] === '1', pub: v[2] === '1' };
	}

	function ecrire(choix) {
		var v = 'v' + (C.version || 1) + '.' + (choix.mesure ? 1 : 0) + '.' + (choix.pub ? 1 : 0);
		document.cookie = NOM + '=' + v + ';max-age=' + DUREE + ';path=/;SameSite=Lax' + (location.protocol === 'https:' ? ';Secure' : '');
	}

	function script(src) {
		var s = document.createElement('script');
		s.async = true;
		s.src = src;
		document.head.appendChild(s);
	}

	function gtagPret() {
		if (window.gtag) return;
		window.dataLayer = window.dataLayer || [];
		window.gtag = function () { window.dataLayer.push(arguments); };
		window.gtag('consent', 'default', { analytics_storage: 'denied', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
		window.gtag('js', new Date());
		script('https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(C.ga4 || C.googleAds));
	}

	function appliquer(choix) {
		if (choix.mesure && C.ga4 && !charge.mesure) {
			charge.mesure = true;
			gtagPret();
			window.gtag('consent', 'update', { analytics_storage: 'granted' });
			window.gtag('config', C.ga4);
		}
		if (choix.pub && !charge.pub) {
			charge.pub = true;
			if (C.googleAds) {
				gtagPret();
				window.gtag('consent', 'update', { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted' });
				window.gtag('config', C.googleAds);
			}
			if (C.metaPixel) {
				/* Code officiel du pixel Meta, chargé seulement maintenant. */
				!function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s); }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
				window.fbq('init', C.metaPixel);
				window.fbq('track', 'PageView');
			}
		}
		// Un retrait de consentement prend effet au prochain chargement de page.
	}

	/* Événement « clic sur l'essai », envoyé seulement si le visiteur a accepté. */
	function evenement(nom) {
		var choix = lire() || {};
		if (choix.mesure && window.gtag && C.ga4) window.gtag('event', nom);
		if (choix.pub && window.fbq) window.fbq('trackCustom', nom);
		if (choix.pub && window.gtag && C.googleAds) window.gtag('event', nom, { send_to: C.googleAds });
	}

	var boite = document.getElementById('duonid-consent');

	function ouvrir(detail) {
		if (!boite) return;
		var choix = lire() || { mesure: false, pub: false };
		boite.querySelectorAll('input[type=checkbox]').forEach(function (i) { i.checked = !!choix[i.name]; });
		montrerChoix(!!detail);
		boite.hidden = false;
		var b = boite.querySelector('button:not([hidden])');
		if (b) b.focus();
	}

	function montrerChoix(oui) {
		boite.querySelector('.duonid-consent__choix').hidden = !oui;
		boite.querySelector('[data-consent=valider]').hidden = !oui;
		boite.querySelector('[data-consent=choisir]').hidden = oui;
	}

	function decider(choix) {
		ecrire(choix);
		boite.hidden = true;
		appliquer(choix);
	}

	if (boite) {
		boite.addEventListener('click', function (e) {
			var b = e.target.closest('[data-consent]');
			if (!b) return;
			var a = b.getAttribute('data-consent');
			if (a === 'accepter') decider({ mesure: true, pub: true });
			if (a === 'refuser') decider({ mesure: false, pub: false });
			if (a === 'choisir') montrerChoix(true);
			if (a === 'valider') {
				var c = { mesure: false, pub: false };
				boite.querySelectorAll('input[type=checkbox]').forEach(function (i) { c[i.name] = i.checked; });
				decider(c);
			}
		});
		var existant = lire();
		if (existant) appliquer(existant); else boite.hidden = false;
	}

	document.addEventListener('click', function (e) {
		var lien = e.target.closest('a');
		if (!lien) return;
		var href = lien.getAttribute('href') || '';
		if (href.indexOf('#duonid-cookies') !== -1) {
			e.preventDefault();
			ouvrir(true);
		}
		if (lien.hasAttribute('data-duonid-essai')) evenement('clic_essai');
	});

	/* Code d'affilié et paramètres de campagne : passés dans l'adresse de l'application, sans rien stocker. */
	var garder = ['ref', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid'];
	var ici = new URLSearchParams(location.search);
	var transmis = garder.filter(function (k) { return ici.has(k); });
	if (transmis.length) {
		document.querySelectorAll('a[data-duonid-essai],a[data-duonid-app]').forEach(function (a) {
			try {
				var u = new URL(a.href);
				transmis.forEach(function (k) { u.searchParams.set(k, ici.get(k)); });
				a.href = u.toString();
			} catch (err) { /* lien non configuré */ }
		});
	}

	window.duonidConsentement = { ouvrir: ouvrir, lire: lire };
})();
