import { factories } from '@strapi/strapi';
import { isAdminRequest } from '../../constants';

export default factories.createCoreController('api::prepaid-card.prepaid-card', ({ strapi }) => ({
  async find(ctx) {
    const user = ctx.state.user;
    const isAdmin = isAdminRequest(ctx);
    if (!user && !isAdmin) return ctx.unauthorized();

    if (!isAdmin) {
      const filters = ctx.query?.filters && typeof ctx.query.filters === 'object'
        ? ctx.query.filters
        : {};

      ctx.query = {
        ...ctx.query,
        filters: {
          ...filters,
          user: user.id,
        },
      };
    }

    return await super.find(ctx);
  },

  async findOne(ctx) {
    const { id } = ctx.params;
    const user = ctx.state.user;
    const isAdmin = isAdminRequest(ctx);
    if (!user && !isAdmin) return ctx.unauthorized();

    const card = await strapi.documents('api::prepaid-card.prepaid-card').findOne({
      documentId: id,
      populate: ['user'],
    });

    if (!card) {
      return ctx.notFound('Prepaid card not found');
    }

    const isOwner = !!user && card.user?.id === user.id;

    if (!isOwner && !isAdmin) {
      return ctx.unauthorized('You are not allowed to view this prepaid card');
    }

    // Raw documents carry the populated user's password hash and tokens
    return await this.sanitizeOutput(card, ctx);
  },
}));
