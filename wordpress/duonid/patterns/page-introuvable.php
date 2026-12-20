<?php
/**
 * Title: Page introuvable
 * Slug: duonid/page-introuvable
 * Inserter: no
 */
?>
<!-- wp:heading {"level":1} -->
<h1 class="wp-block-heading"><?php esc_html_e( 'Cette page n’existe pas', 'duonid' ); ?></h1>
<!-- /wp:heading -->

<!-- wp:paragraph -->
<p><?php esc_html_e( 'Le lien est peut-être ancien. Tu peux repartir de l’accueil.', 'duonid' ); ?></p>
<!-- /wp:paragraph -->

<!-- wp:buttons -->
<div class="wp-block-buttons"><!-- wp:button -->
<div class="wp-block-button"><a class="wp-block-button__link wp-element-button" href="<?php echo esc_url( duonid_theme_accueil() ); ?>"><?php esc_html_e( 'Retour à l’accueil', 'duonid' ); ?></a></div>
<!-- /wp:button --></div>
<!-- /wp:buttons -->
