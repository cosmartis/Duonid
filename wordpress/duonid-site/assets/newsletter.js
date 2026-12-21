/* Newsletter : envoi sans recharger la page (le formulaire marche aussi sans JavaScript). */
(function () {
	'use strict';
	document.querySelectorAll('.duonid-nl__form').forEach(function (f) {
		function voir(sel, oui) { f.querySelectorAll(sel).forEach(function (e) { e.hidden = !oui; }); }
		f.addEventListener('submit', function (e) {
			e.preventDefault();
			var b = f.querySelector('[type=submit]');
			b.disabled = true;
			voir('.duonid-nl__erreur,.duonid-nl__ok', false);
			fetch(f.getAttribute('action'), { method: 'POST', body: new FormData(f), headers: { 'X-DuoNid': '1' }, credentials: 'same-origin' })
				.then(function (r) { return r.json(); })
				.then(function (r) {
					if (!r.ok) throw new Error('refus');
					voir('.duonid-nl__champ', false);
					voir('.duonid-nl__ok', true);
					f.reset();
					var c = (window.duonidConsentement && window.duonidConsentement.lire()) || {};
					if (c.mesure && window.gtag) window.gtag('event', 'inscription_newsletter');
				})
				.catch(function () { voir('.duonid-nl__erreur', true); })
				.finally(function () { b.disabled = false; });
		});
	});
})();
