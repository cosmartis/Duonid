<?php
/**
 * Title: En-tête
 * Slug: duonid/en-tete
 * Inserter: no
 */
$duonid_logo = esc_url( get_theme_file_uri( 'assets/images/logo.png' ) );
$duonid_nom  = esc_attr( get_bloginfo( 'name' ) );
?>
<!-- wp:group {"align":"full","className":"duonid-entete","layout":{"type":"constrained"}} -->
<div class="wp-block-group alignfull duonid-entete"><!-- wp:group {"align":"wide","className":"duonid-entete__ligne","layout":{"type":"flex","flexWrap":"wrap","justifyContent":"space-between"}} -->
<div class="wp-block-group alignwide duonid-entete__ligne"><!-- wp:html -->
<a class="duonid-logo" href="<?php echo esc_url( duonid_theme_accueil() ); ?>" rel="home"><img src="<?php echo $duonid_logo; ?>" width="480" height="150" alt="<?php echo $duonid_nom; ?>" fetchpriority="high"></a>
<!-- /wp:html -->

<!-- wp:html -->
<button type="button" class="duonid-burger" aria-expanded="false" aria-controls="duonid-panneau"><span class="duonid-burger__barres" aria-hidden="true"></span><span class="screen-reader-text"><?php esc_html_e( 'Menu', 'duonid' ); ?></span></button>
<!-- /wp:html -->

<!-- wp:group {"anchor":"duonid-panneau","className":"duonid-entete__panneau","layout":{"type":"flex","flexWrap":"nowrap","justifyContent":"space-between"}} -->
<div id="duonid-panneau" class="wp-block-group duonid-entete__panneau"><!-- wp:duonid/menu {"zone":"principal"} /-->

<!-- wp:buttons {"className":"duonid-entete__actions"} -->
<div class="wp-block-buttons duonid-entete__actions"><!-- wp:button {"className":"is-style-outline duonid-connexion"} -->
<div class="wp-block-button is-style-outline duonid-connexion"><a class="wp-block-button__link wp-element-button" href="#duonid-connexion"><?php esc_html_e( 'Se connecter', 'duonid' ); ?></a></div>
<!-- /wp:button -->

<!-- wp:button -->
<div class="wp-block-button"><a class="wp-block-button__link wp-element-button" href="#duonid-essai"><?php echo esc_html( function_exists( 'duonid_texte_essai' ) ? duonid_texte_essai() : __( 'Essayer gratuitement 7 jours', 'duonid' ) ); ?></a></div>
<!-- /wp:button --></div>
<!-- /wp:buttons --></div>
<!-- /wp:group --></div>
<!-- /wp:group --></div>
<!-- /wp:group -->
