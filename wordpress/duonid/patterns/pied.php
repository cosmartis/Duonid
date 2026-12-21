<?php
/**
 * Title: Pied de page
 * Slug: duonid/pied
 * Inserter: no
 */
?>
<!-- wp:group {"align":"full","className":"duonid-pied","layout":{"type":"constrained"}} -->
<div class="wp-block-group alignfull duonid-pied"><!-- wp:group {"align":"wide","layout":{"type":"flex","flexWrap":"wrap","justifyContent":"space-between","verticalAlignment":"top"}} -->
<div class="wp-block-group alignwide"><!-- wp:group {"className":"duonid-pied__marque","layout":{"type":"flex","orientation":"vertical"}} -->
<div class="wp-block-group duonid-pied__marque"><!-- wp:paragraph {"className":"duonid-pied__nom"} -->
<p class="duonid-pied__nom"><?php echo esc_html( get_bloginfo( 'name' ) ); ?></p>
<!-- /wp:paragraph -->

<!-- wp:paragraph -->
<p><?php esc_html_e( 'L’appli qui simplifie la garde alternée.', 'duonid' ); ?></p>
<!-- /wp:paragraph --></div>
<!-- /wp:group -->

<!-- wp:duonid/menu {"zone":"principal"} /-->

<!-- wp:duonid/menu {"zone":"langues"} /--></div>
<!-- /wp:group -->

<!-- wp:group {"align":"wide","className":"duonid-pied__nl","layout":{"type":"constrained","justifyContent":"left"}} -->
<div class="wp-block-group alignwide duonid-pied__nl"><!-- wp:duonid/newsletter /--></div>
<!-- /wp:group -->

<!-- wp:group {"align":"wide","className":"duonid-pied__bas","layout":{"type":"flex","flexWrap":"wrap","justifyContent":"space-between"}} -->
<div class="wp-block-group alignwide duonid-pied__bas"><!-- wp:duonid/menu {"zone":"legal"} /-->

<!-- wp:paragraph -->
<p>© <?php echo esc_html( gmdate( 'Y' ) . ' ' . get_bloginfo( 'name' ) ); ?></p>
<!-- /wp:paragraph --></div>
<!-- /wp:group --></div>
<!-- /wp:group -->
