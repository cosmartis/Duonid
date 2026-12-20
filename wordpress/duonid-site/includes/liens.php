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

function duonid_url_app( $chemin = '' ) {
	$base = duonid_reglage( 'app_url' );
	if ( ! $base ) {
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
 * Remplace les ancres réservées dans le HTML rendu.
 */
function duonid_remplacer_liens( $html ) {
	if ( ! is_string( $html ) || ! str_contains( $html, '#duonid-' ) ) {
		return $html;
	}
	$essai     = esc_url( duonid_url_essai() );
	$connexion = esc_url( duonid_url_connexion() );
	return str_replace(
		array( 'href="#duonid-essai"', 'href="#duonid-connexion"' ),
		array( 'href="' . $essai . '" data-duonid-essai', 'href="' . $connexion . '" data-duonid-app' ),
		$html
	);
}
add_filter( 'render_block', 'duonid_remplacer_liens', 20 );
