<?php
/**
 * Plugin Name:       DuoNid – Site public
 * Description:       Langues (/fr/, hreflang), prix par pays, consentement avant toute mesure, données structurées, formulaire de contact, newsletter et popup démo Brevo, et installation des pages DuoNid. Indépendante du thème.
 * Version:           1.3.0
 * Requires at least: 6.6
 * Requires PHP:      8.1
 * Author:            DuoNid
 * License:           GPL-2.0-or-later
 * Text Domain:       duonid-site
 * Domain Path:       /languages
 */

defined( 'ABSPATH' ) || exit;

define( 'DUONID_SITE_VERSION', '1.3.0' );
define( 'DUONID_SITE_FILE', __FILE__ );
define( 'DUONID_SITE_DIR', plugin_dir_path( __FILE__ ) );
define( 'DUONID_SITE_URL', plugin_dir_url( __FILE__ ) );

require_once DUONID_SITE_DIR . 'includes/reglages.php';
require_once DUONID_SITE_DIR . 'includes/langues.php';
require_once DUONID_SITE_DIR . 'includes/liens.php';
require_once DUONID_SITE_DIR . 'includes/consentement.php';
require_once DUONID_SITE_DIR . 'includes/seo.php';
require_once DUONID_SITE_DIR . 'includes/blocs.php';
require_once DUONID_SITE_DIR . 'includes/contact.php';
require_once DUONID_SITE_DIR . 'includes/attente.php';
require_once DUONID_SITE_DIR . 'includes/newsletter.php';
require_once DUONID_SITE_DIR . 'includes/demo-popup.php';
require_once DUONID_SITE_DIR . 'includes/contenu.php';
require_once DUONID_SITE_DIR . 'includes/installation.php';

register_activation_hook( __FILE__, 'duonid_activation' );
register_deactivation_hook( __FILE__, 'flush_rewrite_rules' );

/**
 * Activation : réglages par défaut et règles d'adresses.
 */
function duonid_activation() {
	if ( false === get_option( 'duonid_reglages' ) ) {
		add_option( 'duonid_reglages', duonid_reglages_defaut() );
	}
	duonid_enregistrer_taxonomie_langue();
	duonid_regles_adresses();
	flush_rewrite_rules();
}

add_action( 'init', function () {
	load_plugin_textdomain( 'duonid-site', false, dirname( plugin_basename( __FILE__ ) ) . '/languages' );
} );
