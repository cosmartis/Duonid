/**
 * Erreurs métier. Elles portent une clé de traduction, jamais un texte.
 * Règle de cloisonnement : un accès à une ressource d'un autre groupe renvoie
 * toujours NotFound, exactement comme une ressource qui n'existe pas.
 */
export class AppError extends Error {
  constructor(
    public readonly key: string,
    public readonly status: number,
  ) {
    super(key);
  }
}

export class NotFoundError extends AppError {
  constructor() {
    super("erreurs.introuvable", 404);
  }
}

export class ValidationError extends AppError {
  constructor(key = "erreurs.invalide") {
    super(key, 400);
  }
}

export class RateLimitError extends AppError {
  constructor() {
    super("erreurs.tropDeTentatives", 429);
  }
}

export class UnauthenticatedError extends AppError {
  constructor() {
    super("erreurs.connexionRequise", 401);
  }
}

/** Groupe sans abonnement ni essai : lecture et export seulement (règle 7). */
export class LectureSeuleError extends AppError {
  constructor() {
    super("erreurs.lectureSeule", 403);
  }
}
