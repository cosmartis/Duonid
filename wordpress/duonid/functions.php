<?php
/**
 * Thème DuoNid : réglages minimum, tout le reste est dans theme.json.
 */

defined( 'ABSPATH' ) || exit;

define( 'DUONID_THEME_VERSION', '1.1.0' );

add_action( 'after_setup_theme', function () {
	load_theme_textdomain( 'duonid', get_template_directory() . '/languages' );
	add_theme_support( 'editor-styles' );
	add_editor_style( 'assets/css/theme.css' );
	add_theme_support( 'responsive-embeds' );
	remove_theme_support( 'core-block-patterns' );
} );

add_action( 'wp_enqueue_scripts', function () {
	wp_enqueue_style( 'duonid', get_theme_file_uri( 'assets/css/theme.css' ), array(), DUONID_THEME_VERSION );
} );

/**
 * Polices : préchargement des fichiers principaux (latin) pour un affichage rapide.
 */
add_action( 'wp_head', function () {
	foreach ( array( 'instrument-sans-latin-wght-normal.woff2', 'newsreader-latin-wght-normal.woff2' ) as $f ) {
		printf( '<link rel="preload" href="%s" as="font" type="font/woff2" crossorigin>' . "\n", esc_url( get_theme_file_uri( 'assets/fonts/' . $f ) ) );
	}
}, 1 );

/**
 * Allègement : pas d'émojis en image, pas de scripts inutiles.
 */
add_action( 'init', function () {
	remove_action( 'wp_head', 'print_emoji_detection_script', 7 );
	remove_action( 'wp_print_styles', 'print_emoji_styles' );
	remove_action( 'admin_print_scripts', 'print_emoji_detection_script' );
	remove_action( 'admin_print_styles', 'print_emoji_styles' );
	remove_filter( 'the_content_feed', 'wp_staticize_emoji' );
	remove_filter( 'wp_mail', 'wp_staticize_emoji_for_email' );
	remove_action( 'wp_head', 'wp_generator' );
	remove_action( 'wp_head', 'wlwmanifest_link' );
	remove_action( 'wp_head', 'rsd_link' );
} );

add_action( 'init', function () {
	register_block_pattern_category( 'duonid', array( 'label' => 'DuoNid' ) );
} );

/**
 * Adresse de l'accueil dans la langue de la page (fournie par l'extension si elle est active).
 */
function duonid_theme_accueil() {
	return function_exists( 'duonid_url_langue' ) ? duonid_url_langue() : home_url( '/' );
}

/**
 * Accueil et page d'arrivée : l'en-tête prolonge le dégradé.
 */
add_filter( 'body_class', function ( $classes ) {
	if ( is_page_template( array( 'page-accueil', 'page-arrivee' ) ) || in_array( get_page_template_slug(), array( 'page-accueil', 'page-arrivee' ), true ) ) {
		$classes[] = 'duonid-avec-degrade';
	}
	if ( 'page-arrivee' === get_page_template_slug() && is_page() ) {
		$classes[] = 'duonid-modele-arrivee';
	}
	return $classes;
} );

/**
 * Hauteur réelle de l'en-tête posé sur le dégradé (elle varie selon la largeur et la langue) :
 * le haut de la première section s'y ajuste, sans chevauchement.
 */
add_action( 'wp_footer', function () {
	if ( ! in_array( get_page_template_slug(), array( 'page-accueil', 'page-arrivee' ), true ) ) {
		return;
	}
	?>
	<script>(function(){var h=document.querySelector('.duonid-avec-degrade header.wp-block-template-part');if(!h)return;function m(){document.documentElement.style.setProperty('--duonid-h-entete',h.offsetHeight+'px');}m();if(window.ResizeObserver)new ResizeObserver(m).observe(h);})();</script>
	<?php
}, 1 );

/**
 * Bouton menu (téléphone) : ouvre et ferme le panneau de l'en-tête.
 */
add_action( 'wp_footer', function () {
	?>
	<script>(function(){document.querySelectorAll('.duonid-burger').forEach(function(b){var h=b.closest('.duonid-entete'),p=document.getElementById(b.getAttribute('aria-controls'));if(!h||!p)return;function f(o){h.classList.toggle('est-ouvert',o);b.setAttribute('aria-expanded',o?'true':'false');}b.addEventListener('click',function(){f(b.getAttribute('aria-expanded')!=='true');});p.addEventListener('click',function(e){if(e.target.closest('a'))f(false);});document.addEventListener('keydown',function(e){if(e.key==='Escape'&&b.getAttribute('aria-expanded')==='true'){f(false);b.focus();}});});})();</script>
	<?php
}, 2 );
