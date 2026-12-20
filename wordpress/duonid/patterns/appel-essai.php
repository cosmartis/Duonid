<?php
/**
 * Title: Appel à l’essai
 * Slug: duonid/appel-essai
 * Categories: duonid, call-to-action
 * Description: Encadré avec le bouton « Commencer l’essai ».
 */
?>
<!-- wp:group {"className":"duonid-encadre","layout":{"type":"constrained"}} -->
<div class="wp-block-group duonid-encadre"><!-- wp:heading {"level":3} -->
<h3 class="wp-block-heading"><?php esc_html_e( 'L’autre parent peut répondre depuis un simple lien, sans obligation d’installer l’application.', 'duonid' ); ?></h3>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p><?php esc_html_e( 'Il ouvre le lien reçu et répond en un geste.', 'duonid' ); ?></p>
<!-- /wp:paragraph -->

<!-- wp:buttons -->
<div class="wp-block-buttons"><!-- wp:button -->
<div class="wp-block-button"><a class="wp-block-button__link wp-element-button" href="#duonid-essai"><?php esc_html_e( 'Commencer l’essai', 'duonid' ); ?></a></div>
<!-- /wp:button --></div>
<!-- /wp:buttons --></div>
<!-- /wp:group -->
