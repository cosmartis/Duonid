<?php
/**
 * Liens vers l'application.
 *
 * Dans l'éditeur, un bouton pointe vers « #duonid-essai » ou « #duonid-connexion ».
 * À l'affichage, l'extension le remplace par la vraie adresse de l'application
 * (réglage), avec la langue. Le code d'affilié (?ref=) et les paramètres de
 * campagne présents dans l'adresse sont transmis par le script, sans cookie.
 */

defined( 'ABSPATH' ) || exit;

/**
 * L'application est-elle configurée sur une adresse distincte du site ?
 * Si l'adresse pointe vers le site WordPress lui-même, les liens ne mèneraient nulle part
 * (ou en boucle) : on les considère comme non configurés.
 */
function duonid_app_configuree() {
	$base = (string) duonid_reglage( 'app_url' );
	if ( ! $base ) {
		return false;
	}
	$sans_www = function ( $u ) {
		return preg_replace( '/^www\./', '', strtolower( (string) wp_parse_url( $u, PHP_URL_HOST ) ) );
	};
	return $sans_www( $base ) !== '' && $sans_www( $base ) !== $sans_www( home_url() );
}

function duonid_url_app( $chemin = '' ) {
	$base = duonid_reglage( 'app_url' );
	if ( ! duonid_app_configuree() ) {
		return '';
	}
	return add_query_arg( 'lang', duonid_langue_courante(), $base . $chemin );
}

function duonid_url_essai() {
	$url = duonid_url_app( duonid_reglage( 'chemin_essai' ) );
	return $url ? $url : '#';
}

function duonid_url_connexion() {
	$url = duonid_url_app( duonid_reglage( 'chemin_connexion' ) );
	return $url ? $url : '#';
}

/**
 * Texte du bouton d'essai : « Essayer gratuitement 7 jours » (selon la durée réglée).
 */
function duonid_texte_essai() {
	$jours = (int) duonid_reglage( 'essai_jours' );
	return $jours > 0
		/* translators: %d: nombre de jours d'essai */
		? sprintf( _n( 'Essayer gratuitement %d jour', 'Essayer gratuitement %d jours', $jours, 'duonid-site' ), $jours )
		: __( 'Essayer gratuitement', 'duonid-site' );
}

/**
 * Remplace les ancres réservées dans le HTML rendu.
 */
function duonid_remplacer_liens( $html ) {
	if ( ! is_string( $html ) || ! str_contains( $html, '#duonid-' ) ) {
		return $html;
	}
	// Application pas encore en ligne : on masque les boutons plutôt que d'envoyer nulle part.
	if ( ! duonid_app_configuree() ) {
		$html = preg_replace( '#<div class="wp-block-button[^"]*">\s*<a [^>]*href="\#duonid-(?:essai|connexion)"[^>]*>.*?</a>\s*</div>#s', '', $html );
		return str_replace( array( 'href="#duonid-essai"', 'href="#duonid-connexion"' ), 'href="#"', $html );
	}
	// Ancien texte par défaut des boutons d'essai → accroche actuelle (un texte personnalisé est gardé).
	$html = preg_replace_callback(
		'#(<a [^>]*href="\#duonid-essai"[^>]*>)\s*Commencer l(?:’|&rsquo;|\')essai\s*(</a>)#u',
		function ( $m ) {
			return $m[1] . esc_html( duonid_texte_essai() ) . $m[2];
		},
		$html
	);
	$essai     = esc_url( duonid_url_essai() );
	$connexion = esc_url( duonid_url_connexion() );
	return str_replace(
		array( 'href="#duonid-essai"', 'href="#duonid-connexion"' ),
		array( 'href="' . $essai . '" data-duonid-essai', 'href="' . $connexion . '" data-duonid-app' ),
		$html
	);
}
add_filter( 'render_block', 'duonid_remplacer_liens', 20 );
