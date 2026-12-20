<?php
/**
 * Consentement avant toute mesure.
 *
 * Aucun script de Google ou de Meta n'est chargé avant que le visiteur accepte.
 * « Tout refuser » est aussi visible que « Tout accepter ». Le choix est gardé
 * 6 mois dans un cookie technique (duonid_consent), puis redemandé.
 */

defined( 'ABSPATH' ) || exit;

add_action( 'wp_enqueue_scripts', function () {
	wp_enqueue_style( 'duonid-consentement', DUONID_SITE_URL . 'assets/consentement.css', array(), DUONID_SITE_VERSION );
	wp_enqueue_script(
		'duonid-consentement',
		DUONID_SITE_URL . 'assets/consentement.js',
		array(),
		DUONID_SITE_VERSION,
		array(
			'in_footer' => true,
			'strategy'  => 'defer',
		)
	);
	$r = duonid_reglage();
	wp_add_inline_script(
		'duonid-consentement',
		'window.duonidConfig=' . wp_json_encode(
			array(
				'ga4'       => $r['ga4'],
				'googleAds' => $r['google_ads'],
				'metaPixel' => $r['meta_pixel'],
				'version'   => 1,
			)
		) . ';',
		'before'
	);
} );

/**
 * Lien vers la page « Cookies » de la langue courante, si elle existe.
 */
function duonid_url_page_cookies() {
	$racine = duonid_racine_langue( duonid_langue_courante() );
	if ( ! $racine ) {
		return '';
	}
	$ids = get_posts(
		array(
			'post_type'      => 'page',
			'post_parent'    => $racine,
			'post_status'    => 'publish',
			'meta_key'       => '_duonid_cle', // phpcs:ignore WordPress.DB.SlowDBQuery
			'meta_value'     => 'cookies', // phpcs:ignore WordPress.DB.SlowDBQuery
			'fields'         => 'ids',
			'posts_per_page' => 1,
		)
	);
	return $ids ? get_permalink( $ids[0] ) : '';
}

add_action( 'wp_footer', function () {
	$r = duonid_reglage();
	// Rien à demander tant qu'aucun outil de mesure n'est configuré.
	if ( ! $r['ga4'] && ! $r['google_ads'] && ! $r['meta_pixel'] ) {
		return;
	}
	$cookies = duonid_url_page_cookies();
	?>
	<div id="duonid-consent" class="duonid-consent" role="dialog" aria-modal="false" aria-labelledby="duonid-consent-titre" hidden>
		<div class="duonid-consent__boite">
			<p id="duonid-consent-titre" class="duonid-consent__titre"><?php esc_html_e( 'Ton choix pour les cookies', 'duonid-site' ); ?></p>
			<p><?php esc_html_e( 'Avec ton accord, on mesure les visites et l’efficacité de nos publicités. Rien n’est chargé sans ton accord, et tu peux changer d’avis à tout moment en bas de page.', 'duonid-site' ); ?>
			<?php if ( $cookies ) : ?>
				<a href="<?php echo esc_url( $cookies ); ?>"><?php esc_html_e( 'En savoir plus', 'duonid-site' ); ?></a>
			<?php endif; ?></p>
			<div class="duonid-consent__choix" hidden>
				<?php if ( $r['ga4'] ) : ?>
				<label><input type="checkbox" name="mesure"> <span><strong><?php esc_html_e( 'Mesure d’audience', 'duonid-site' ); ?></strong><br><?php esc_html_e( 'Google Analytics : pages vues, clics sur l’essai.', 'duonid-site' ); ?></span></label>
				<?php endif; ?>
				<?php if ( $r['google_ads'] || $r['meta_pixel'] ) : ?>
				<label><input type="checkbox" name="pub"> <span><strong><?php esc_html_e( 'Publicité', 'duonid-site' ); ?></strong><br><?php esc_html_e( 'Meta et Google Ads : savoir quelle publicité t’a amené ici.', 'duonid-site' ); ?></span></label>
				<?php endif; ?>
			</div>
			<div class="duonid-consent__boutons">
				<button type="button" data-consent="refuser"><?php esc_html_e( 'Tout refuser', 'duonid-site' ); ?></button>
				<button type="button" data-consent="choisir"><?php esc_html_e( 'Choisir', 'duonid-site' ); ?></button>
				<button type="button" data-consent="valider" hidden><?php esc_html_e( 'Valider mon choix', 'duonid-site' ); ?></button>
				<button type="button" data-consent="accepter"><?php esc_html_e( 'Tout accepter', 'duonid-site' ); ?></button>
			</div>
		</div>
	</div>
	<?php
}, 50 );
