import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { AuthenticatedRequest } from '../types.js';
import { prisma } from '../libs/prisma.js';
import { authenticate } from '../middleware/auth.js';

const productCache = new Map<string, { data: unknown; expires: number }>();
const CACHE_TTL = 5_000;

function nonNegativeNumber(value: unknown): number | null {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function clearProductCache() {
  productCache.clear();
}

export const productRouter = Router();

productRouter.get('/', async (req, res, next) => {
  try {
    const { page = '1', limit = '12', search, category, brand } = req.query;
    const requestedPage = Number(page);
    const requestedLimit = Number(limit);
    const pageNumber = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
    const pageSize = Number.isInteger(requestedLimit) && requestedLimit > 0
      ? Math.min(3000, requestedLimit)
      : 12;

    const cacheKey = `${pageNumber}:${pageSize}:${search || ''}:${category || ''}:${brand || ''}`;
    const cached = productCache.get(cacheKey);
    if (cached && cached.expires > Date.now()) {
      return res.json(cached.data);
    }

    const where: Prisma.ProductWhereInput = {
      status: { equals: 'ACTIVE', mode: 'insensitive' },
    };

    if (search && typeof search === 'string') {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (category && typeof category === 'string') {
      where.category = { slug: category };
    }

    if (brand && typeof brand === 'string') {
      where.brand = { slug: brand };
    }

    const products = await prisma.product.findMany({
      where,
      include: {
        brand: { select: { name: true } },
        category: { select: { name: true } },
        inventory: { select: { available: true } },
      },
      skip: (pageNumber - 1) * pageSize,
      take: pageSize,
      orderBy: { updatedAt: 'desc' },
    });
    const payload = { page: pageNumber, limit: pageSize, products };
    productCache.set(cacheKey, { data: payload, expires: Date.now() + CACHE_TTL });
    return res.json(payload);
  } catch (error) {
    next(error);
  }
});

productRouter.get('/slug/:slug', async (req, res, next) => {
  try {
    const { slug } = req.params;
    const product = await prisma.product.findFirst({
      where: { slug, status: 'ACTIVE' },
      include: { brand: true, category: true, inventory: true, variants: true },
    });
    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }
    return res.json(product);
  } catch (error) {
    next(error);
  }
});

productRouter.get('/categories', async (_req, res, next) => {
  try {
    const categories = await prisma.category.findMany({ orderBy: { name: 'asc' } });
    return res.json({ categories });
  } catch (error) {
    next(error);
  }
});

productRouter.delete('/categories/:id', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'ADMIN') {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ message: 'Category id is required' });
    }

    const productCount = await prisma.product.count({
      where: { categoryId: id, status: 'ACTIVE' },
    });

    if (productCount > 0) {
      return res.status(400).json({ message: 'Cannot delete category with active products' });
    }

    await prisma.category.delete({
      where: { id },
    });

    clearProductCache();
    return res.status(204).send();
  } catch (error) {
    next(error);
  }
});

productRouter.get('/brands', async (req, res, next) => {
  try {
    const brands = await prisma.brand.findMany({ orderBy: { name: 'asc' } });
    return res.json({ brands });
  } catch (error) {
    next(error);
  }
});

productRouter.get('/ping', (_req, res) => res.json({ ping: 'pong' }));

productRouter.post('/brands', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'ADMIN') {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const { name } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ message: 'Brand name is required' });
    }

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const brand = await prisma.brand.create({
      data: {
        name: name.trim(),
        slug,
      },
    });

    return res.status(201).json(brand);
  } catch (error) {
    next(error);
  }
});

productRouter.delete('/brands/:id', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'ADMIN') {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ message: 'Brand id is required' });
    }

    const productCount = await prisma.product.count({
      where: { brandId: id },
    });

    if (productCount > 0) {
      return res.status(400).json({ message: 'Cannot delete brand with associated products' });
    }

    await prisma.brand.delete({
      where: { id },
    });

    clearProductCache();
    return res.status(204).send();
  } catch (error) {
    next(error);
  }
});

productRouter.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const product = await prisma.product.findFirst({
      where: { id, status: 'ACTIVE' },
      include: { brand: true, category: true, inventory: true, variants: true },
    });
    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }
    return res.json(product);
  } catch (error) {
    next(error);
  }
});

productRouter.post('/', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'ADMIN') {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const { sku, name, slug, description, brandId, categoryId, images = [], price, salePrice, stock, specifications, status = 'ACTIVE' } = req.body;
    if (
      typeof sku !== 'string' || !sku.trim() ||
      typeof name !== 'string' || !name.trim() ||
      typeof slug !== 'string' || !slug.trim() ||
      typeof description !== 'string' ||
      typeof brandId !== 'string' || !brandId ||
      typeof categoryId !== 'string' || !categoryId
    ) {
      return res.status(400).json({ message: 'Missing required product fields' });
    }

    const numericPrice = nonNegativeNumber(price);
    const numericStock = nonNegativeNumber(stock);
    const hasSalePrice = salePrice != null && salePrice !== '';
    const numericSalePrice = hasSalePrice ? nonNegativeNumber(salePrice) : undefined;
    if (
      numericPrice === null ||
      numericStock === null ||
      !Number.isInteger(numericStock) || numericStock < 0 ||
      (hasSalePrice && (numericSalePrice === null || numericSalePrice === undefined || numericSalePrice > numericPrice))
    ) {
      return res.status(400).json({ message: 'Price and stock must be valid; stock must be a non-negative integer and sale price cannot exceed price.' });
    }

    if (!Array.isArray(images) || images.length > 5 || !images.every((image: unknown) => typeof image === 'string')) {
      return res.status(400).json({ message: 'Products may have up to 5 image URLs.' });
    }
    if (!['ACTIVE', 'DRAFT', 'INACTIVE'].includes(status)) {
      return res.status(400).json({ message: 'Invalid product status.' });
    }

    let parsedSpecifications: Prisma.InputJsonValue | undefined;
    if (specifications) {
      try {
        parsedSpecifications = JSON.parse(specifications) as Prisma.InputJsonValue;
      } catch {
        return res.status(400).json({ message: 'Specifications must be valid JSON.' });
      }
    }

    const product = await prisma.product.create({
      data: {
        sku: sku.trim(),
        name: name.trim(),
        slug: slug.trim(),
        description,
        brandId,
        categoryId,
        images,
        price: numericPrice,
        salePrice: numericSalePrice,
        stock: numericStock,
        status,
        specifications: parsedSpecifications,
        inventory: { create: { available: numericStock, reserved: 0, sold: 0 } },
      },
    });

    clearProductCache();
    return res.status(201).json(product);
  } catch (error) {
    next(error);
  }
});

productRouter.put('/:id', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'ADMIN') {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const { id } = req.params;
    const { sku, name, slug, description, brandId, categoryId, images, price, salePrice, stock, specifications, status } = req.body;

    const currentProduct = await prisma.product.findUnique({
      where: { id },
      select: { id: true, price: true, salePrice: true },
    });
    if (!currentProduct) return res.status(404).json({ message: 'Product not found' });

    let numericPrice: number | undefined;
    if (price !== undefined) {
      const parsedPrice = nonNegativeNumber(price);
      if (parsedPrice === null) {
        return res.status(400).json({ message: 'Price must be a non-negative number.' });
      }
      numericPrice = parsedPrice;
    }

    let numericSalePrice: number | null | undefined = undefined;
    if (salePrice === null || salePrice === '') {
      numericSalePrice = null;
    } else if (salePrice !== undefined) {
      const parsedSalePrice = nonNegativeNumber(salePrice);
      if (parsedSalePrice === null) {
        return res.status(400).json({ message: 'Sale price must be a non-negative number.' });
      }
      numericSalePrice = parsedSalePrice;
    }
    const finalPrice = numericPrice ?? currentProduct.price;
    const finalSalePrice = salePrice === undefined ? currentProduct.salePrice : numericSalePrice;
    if (finalSalePrice != null && finalSalePrice > finalPrice) {
      return res.status(400).json({ message: 'Sale price cannot exceed price.' });
    }

    let numericStock: number | undefined;
    if (stock !== undefined) {
      const parsedStock = nonNegativeNumber(stock);
      if (parsedStock === null || !Number.isInteger(parsedStock)) {
        return res.status(400).json({ message: 'Stock must be a non-negative integer.' });
      }
      numericStock = parsedStock;
    }

    if (
      (sku !== undefined && (typeof sku !== 'string' || !sku.trim())) ||
      (name !== undefined && (typeof name !== 'string' || !name.trim())) ||
      (slug !== undefined && (typeof slug !== 'string' || !slug.trim())) ||
      (description !== undefined && typeof description !== 'string') ||
      (brandId !== undefined && (typeof brandId !== 'string' || !brandId.trim())) ||
      (categoryId !== undefined && (typeof categoryId !== 'string' || !categoryId.trim())) ||
      (specifications !== undefined && specifications !== null && typeof specifications !== 'string')
    ) {
      return res.status(400).json({ message: 'Invalid product fields.' });
    }

    if (images !== undefined && (!Array.isArray(images) || images.length > 5 || !images.every((image: unknown) => typeof image === 'string'))) {
      return res.status(400).json({ message: 'Products may have up to 5 image URLs.' });
    }
    if (status !== undefined && !['ACTIVE', 'DRAFT', 'INACTIVE'].includes(status)) {
      return res.status(400).json({ message: 'Invalid product status.' });
    }

    const updateData: Prisma.ProductUpdateInput = {};
    if (sku !== undefined) updateData.sku = sku.trim();
    if (name !== undefined) updateData.name = name.trim();
    if (slug !== undefined) updateData.slug = slug.trim();
    if (description !== undefined) updateData.description = description;
    if (brandId !== undefined) updateData.brand = { connect: { id: brandId } };
    if (categoryId !== undefined) updateData.category = { connect: { id: categoryId } };
    if (images !== undefined) updateData.images = images;
    if (numericPrice !== undefined) updateData.price = numericPrice;
    if (salePrice !== undefined) updateData.salePrice = numericSalePrice;
    if (numericStock !== undefined) {
      updateData.stock = numericStock;
      updateData.inventory = {
        upsert: {
          update: { available: numericStock },
          create: { available: numericStock, reserved: 0, sold: 0 },
        },
      };
    }
    if (specifications !== undefined) {
      try {
        updateData.specifications = specifications ? JSON.parse(specifications) : null;
      } catch {
        return res.status(400).json({ message: 'Specifications must be valid JSON.' });
      }
    }
    if (status !== undefined) updateData.status = status;

    const product = await prisma.product.update({
      where: { id },
      data: updateData,
      include: { brand: true, category: true, inventory: true },
    });

    clearProductCache();
    return res.json(product);
  } catch (error) {
    next(error);
  }
});

productRouter.delete('/:id', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'ADMIN') {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const { id } = req.params;
    await prisma.product.delete({ where: { id } });
    clearProductCache();
    return res.status(204).send();
  } catch (error) {
    next(error);
  }
});

productRouter.post('/categories', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = req.user;
    if (!user || user.role !== 'ADMIN') {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const { name } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ message: 'Category name is required' });
    }

    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const category = await prisma.category.create({
      data: {
        name: name.trim(),
        slug,
      },
    });

    clearProductCache();
    return res.status(201).json(category);
  } catch (error) {
    next(error);
  }
});
