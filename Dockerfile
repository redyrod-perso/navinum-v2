FROM dunglas/frankenphp:1.14.3-builder-php8.6.1

# Installer git
RUN apt-get update && apt-get install -y \
    git \
    zip \
    libzip-dev \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

ARG APP_ENV

WORKDIR /app

COPY . /app

# Extensions PHP (gd : lecture et miniatures des images de la médiathèque, #83 ; mbstring : plus fourni par les images PHP 8.6)
RUN install-php-extensions pdo_pgsql intl gd mbstring
# Envoi d'images dans l'admin : 8 Mo par fichier
RUN printf "upload_max_filesize = 8M\npost_max_size = 10M\n" > /usr/local/etc/php/conf.d/navinum-envois.ini
# extension PHP zip
RUN docker-php-ext-install zip

#RUN curl -sS https://getcomposer.org/installer | php -- --install-dir=/usr/local/bin --filename=composer

# Installer Composer
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

# Installer les dépendances PHP (sans dev en production, sans scripts)
RUN if [ "$APP_ENV" = "prod" ]; then \
        composer install --no-dev --optimize-autoloader --no-interaction --no-scripts; \
    else \
        composer install --no-interaction --no-scripts; \
    fi

# Créer les répertoires nécessaires
RUN mkdir -p var/cache var/log var/sessions
