<?php
/**
 * Title: En-tête de la page d’arrivée
 * Slug: duonid/en-tete-arrivee
 * Inserter: no
 */
$duonid_logo = esc_url( get_theme_file_uri( 'assets/images/logo.png' ) );
$duonid_nom  = esc_attr( get_bloginfo( 'name' ) );
?>
<!-- wp:group {"align":"full","className":"duonid-entete duonid-entete--arrivee","layout":{"type":"constrained"}} -->
<div class="wp-block-group alignfull duonid-entete duonid-entete--arrivee"><!-- wp:group {"align":"wide","className":"duonid-entete__ligne","layout":{"type":"flex","flexWrap":"nowrap","justifyContent":"space-between"}} -->
<div class="wp-block-group alignwide duonid-entete__ligne"><!-- wp:html -->
<a class="duonid-logo" href="<?php echo esc_url( duonid_theme_accueil() ); ?>" rel="home"><img src="<?php echo $duonid_logo; ?>" width="480" height="150" alt="<?php echo $duonid_nom; ?>" fetchpriority="high"></a>
<!-- /wp:html -->

<!-- wp:buttons -->
<div class="wp-block-buttons"><!-- wp:button -->
<div class="wp-block-button"><a class="wp-block-button__link wp-element-button" href="#duonid-essai"><?php echo esc_html( function_exists( 'duonid_texte_essai' ) ? duonid_texte_essai() : __( 'Essayer gratuitement 7 jours', 'duonid' ) ); ?></a></div>
<!-- /wp:button --></div>
<!-- /wp:buttons --></div>
<!-- /wp:group --></div>
<!-- /wp:group -->
