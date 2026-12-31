FROM hashicorp/terraform:1.10

# Store .terraform/ plugin data inside the image (outside the /workspace mount)
# so providers are baked in at build time and never overwritten by host mounts.
ENV TF_DATA_DIR=/opt/terraform-data

COPY terraform/versions.tf terraform/.terraform.lock.hcl /tmp/tf-init/
RUN terraform -chdir=/tmp/tf-init init -backend=false -input=false \
    && rm -rf /tmp/tf-init

COPY docker/terraform/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN sed -i 's/\r$//' /usr/local/bin/entrypoint.sh \
    && chmod +x /usr/local/bin/entrypoint.sh

WORKDIR /workspace/terraform

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["plan"]
