import { Controller, Get } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator';
import { Category } from './entities/category.entity';

interface CategoryResponse {
  id: string;
  name: string;
  slug: string;
}

/**
 * Fixed category list (seeded via migration, per phase-04-channel-management/
 * TD-01) — no admin CRUD in this phase, read-only and anonymous.
 */
@ApiTags('categories')
@Controller('categories')
export class CategoriesController {
  constructor(
    @InjectRepository(Category)
    private readonly categoryRepository: Repository<Category>,
  ) {}

  @Public()
  @Get()
  @ApiOperation({
    summary: 'List available video categories',
    description:
      'Returns the fixed, seeded list of video categories. Anonymous access.',
  })
  @ApiResponse({
    status: 200,
    description: 'List of categories',
    schema: {
      type: 'array',
      items: {
        required: ['id', 'name', 'slug'],
        properties: {
          id: { type: 'string', format: 'uuid' },
          name: { type: 'string' },
          slug: { type: 'string' },
        },
      },
    },
  })
  async findAll(): Promise<CategoryResponse[]> {
    const categories = await this.categoryRepository.find({
      order: { name: 'ASC' },
    });
    return categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug }));
  }
}
