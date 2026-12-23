# syntax=docker/dockerfile:1

# Pousar website: static files served by nginx as a non-root user.
# Build context: this directory (Coolify base directory /site). Listens on 8080.

FROM nginxinc/nginx-unprivileged:1.31.7-alpine

# The base image is published less often than its system packages are fixed.
USER root
RUN apk upgrade --no-cache
USER 101

# The contact address shown on every page. Change it here, or override it with
# a runtime environment variable of the same name (e.g. in Coolify). It must be
# a plain address: nginx/05-check-contact-email.sh stops the container at start
# if it contains anything else (a quote would break the generated config).
# NGINX_ENVSUBST_FILTER limits the template substitution to this one variable,
# so no other environment variable can end up in the config.
ENV CONTACT_EMAIL=support@northedge.app \
    NGINX_ENVSUBST_FILTER=CONTACT_EMAIL

COPY --chmod=755 nginx/05-check-contact-email.sh /docker-entrypoint.d/05-check-contact-email.sh
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY public/ /usr/share/nginx/site/

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
