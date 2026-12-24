'use strict';

// Erreur commune à tous les adaptateurs de format.
class FormatError extends Error {
  constructor(format, operation, message) {
    super(message);
    this.name = 'FormatError';
    this.format = format;
    this.operation = operation;
  }
}

module.exports = { FormatError };