<?php
/**
 * Suppression de l'extension : seuls ses réglages sont effacés.
 * Les pages, articles et l'icône du site restent en place.
 */
defined( 'WP_UNINSTALL_PLUGIN' ) || exit;
delete_option( 'duonid_reglages' );
