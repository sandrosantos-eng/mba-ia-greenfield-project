export abstract class DomainException extends Error {
  constructor(
    public readonly errorCode: string,
    public readonly httpStatus: number,
    message: string,
  ) {
    super(message);
    this.name = this.constructor.name;
  }
}

export class EmailAlreadyExistsException extends DomainException {
  constructor() {
    super('EMAIL_ALREADY_EXISTS', 409, 'Email is already registered');
  }
}

export class InvalidCredentialsException extends DomainException {
  constructor() {
    super('INVALID_CREDENTIALS', 401, 'Invalid email or password');
  }
}

export class EmailNotConfirmedException extends DomainException {
  constructor() {
    super('EMAIL_NOT_CONFIRMED', 403, 'Email address has not been confirmed');
  }
}

export class InvalidTokenException extends DomainException {
  constructor() {
    super('INVALID_TOKEN', 401, 'Token is invalid');
  }
}

export class TokenExpiredException extends DomainException {
  constructor() {
    super('TOKEN_EXPIRED', 401, 'Token has expired');
  }
}

export class TokenReuseDetectedException extends DomainException {
  constructor() {
    super(
      'TOKEN_REUSE_DETECTED',
      401,
      'Token reuse detected — all sessions revoked',
    );
  }
}

export class VideoNotFoundException extends DomainException {
  constructor() {
    super('VIDEO_NOT_FOUND', 404, 'Video not found');
  }
}

export class VideoNotReadyException extends DomainException {
  constructor() {
    super('VIDEO_NOT_READY', 409, 'Video is not ready yet');
  }
}

export class VideoProcessingFailedException extends DomainException {
  constructor() {
    super('VIDEO_PROCESSING_FAILED', 422, 'Video processing has failed');
  }
}

export class VideoForbiddenException extends DomainException {
  constructor() {
    super('VIDEO_FORBIDDEN', 403, 'You do not own this video');
  }
}

export class VideoNotPublishableException extends DomainException {
  constructor() {
    super(
      'VIDEO_NOT_PUBLISHABLE',
      409,
      'Video must be ready and have a title before it can be published',
    );
  }
}

export class CategoryNotFoundException extends DomainException {
  constructor() {
    super('CATEGORY_NOT_FOUND', 404, 'Category not found');
  }
}

export class ChannelNotFoundException extends DomainException {
  constructor() {
    super('CHANNEL_NOT_FOUND', 404, 'Channel not found');
  }
}

export class InvalidThumbnailFileException extends DomainException {
  constructor() {
    super(
      'INVALID_THUMBNAIL_FILE',
      400,
      'Thumbnail must be a JPEG, PNG, or WebP image',
    );
  }
}

export class ChannelForbiddenException extends DomainException {
  constructor() {
    super('CHANNEL_FORBIDDEN', 403, 'You do not own this channel');
  }
}

export class ChannelNicknameTakenException extends DomainException {
  constructor() {
    super('CHANNEL_NICKNAME_TAKEN', 409, 'Nickname is already taken');
  }
}

export class CommentNotFoundException extends DomainException {
  constructor() {
    super('COMMENT_NOT_FOUND', 404, 'Comment not found');
  }
}

export class CommentForbiddenException extends DomainException {
  constructor() {
    super('COMMENT_FORBIDDEN', 403, 'You do not own this comment');
  }
}

export class InvalidCommentParentException extends DomainException {
  constructor() {
    super(
      'INVALID_COMMENT_PARENT',
      400,
      'Parent comment does not belong to this video',
    );
  }
}
